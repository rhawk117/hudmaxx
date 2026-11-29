/**
 * Permission collector: records the permission prompt that is open and counts
 * the approvals. A tool.check ask is stored as pending and not open, because
 * in auto mode the mode answers and no dialog opens; the record turns open
 * only when classic.PermissionRequest fires for the same tool. When the call
 * ends the record is cleared, and an approval is counted only when the prompt
 * was open and the call ran. Nothing here draws or decides.
 */
import type { Args, EngineInterface, ToolCheckResult } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';
import type { AgentFacts, PendingPermission, ToolCall } from '../adapter/state';
import { explainTool } from './explain_command';
import { fingerprint } from './fingerprint';
import type { ToolOutcome } from './collect_tools';
import { toolTarget } from './tool_target';

const SUMMARY_COLUMNS = 80;

export type PermissionDeps = Pick<Deps, 'state' | 'clock'>;

interface Earlier {
    count: number;
    lastAt: number | null;
}

function agentName(
    agents: readonly AgentFacts[],
    agentId: string | null,
): string | null {
    if (agentId === null) {
        return null;
    }
    const found = agents.find((agent) => agent.id === agentId);
    return found?.name ?? null;
}

function endedAt(call: ToolCall): number | null {
    if (call.durationMs === null) {
        return null;
    }
    return call.at + call.durationMs;
}

function earlierCalls(
    feed: readonly ToolCall[],
    toolUseId: string,
    print: string,
): Earlier {
    const same = feed.filter(
        (call) => call.fingerprint === print && call.id !== toolUseId,
    );
    const ends = same
        .map((call) => endedAt(call))
        .filter((end): end is number => end !== null);
    return {
        count: same.length,
        lastAt: ends.length === 0 ? null : Math.max(...ends),
    };
}

async function buildPending(
    deps: PermissionDeps,
    e: Args<'tool.check'>,
    verdict: ToolCheckResult,
): Promise<PendingPermission> {
    const toolUseId = e.tool_use_id ?? '';
    const facts = explainTool(e.tool, e.input);
    const { feed } = await deps.state.tools.get();
    const agents = await deps.state.agents.get();
    const agentId = e.agentId ?? null;
    const seen = earlierCalls(feed, toolUseId, fingerprint(e.tool, e.input));
    return {
        toolUseId,
        tool: e.tool,
        open: false,
        summary: toolTarget(e.tool, e.input, SUMMARY_COLUMNS),
        reason: verdict.reason ?? null,
        rule: verdict.rule ?? null,
        touches: facts.touches,
        usesNetwork: facts.usesNetwork,
        risk: facts.risk,
        agentId,
        agentName: agentName(agents, agentId),
        askedAt: await deps.clock.now(),
        seenCount: seen.count,
        seenLastAt: seen.lastAt,
    };
}

function isClean(outcome: ToolOutcome): boolean {
    if (outcome.kind === 'failure') {
        return false;
    }
    const { isError, deny } = outcome.reply as {
        isError?: boolean;
        deny?: string;
    };
    return isError !== true && typeof deny !== 'string';
}

export async function recordPermissionAskWith(
    deps: PermissionDeps,
    e: Args<'tool.check'>,
    verdict: ToolCheckResult,
): Promise<void> {
    if (verdict.decision !== 'ask' || e.tool_use_id === undefined) {
        return;
    }
    const pending = await buildPending(deps, e, verdict);
    await deps.state.permission.update((current) => ({
        ...current,
        pending,
    }));
}

export async function recordPermissionAsk(
    $: EngineInterface,
    e: Args<'tool.check'>,
    verdict: ToolCheckResult,
): Promise<void> {
    await recordPermissionAskWith(createDeps($), e, verdict);
}

export async function openPermissionWith(
    deps: PermissionDeps,
    e: Args<'classic.PermissionRequest'>,
): Promise<void> {
    await deps.state.permission.update((current) => {
        const { pending } = current;
        if (pending === null) {
            return current;
        }
        if (pending.tool !== e.tool_name) {
            return current;
        }
        return { ...current, pending: { ...pending, open: true } };
    });
}

export async function openPermission(
    $: EngineInterface,
    e: Args<'classic.PermissionRequest'>,
): Promise<void> {
    await openPermissionWith(createDeps($), e);
}

export async function settlePermissionWith(
    deps: PermissionDeps,
    e: Args<'tool.call'>,
    outcome: ToolOutcome,
): Promise<void> {
    const approved = isClean(outcome);
    await deps.state.permission.update((current) => {
        const { pending } = current;
        if (pending === null) {
            return current;
        }
        if (pending.toolUseId !== e.tool_use_id) {
            return current;
        }
        const counted = pending.open && approved;
        return {
            pending: null,
            approvals: current.approvals + (counted ? 1 : 0),
        };
    });
}

export async function settlePermission(
    $: EngineInterface,
    e: Args<'tool.call'>,
    outcome: ToolOutcome,
): Promise<void> {
    await settlePermissionWith(createDeps($), e, outcome);
}

export async function clearPermissionWith(deps: PermissionDeps): Promise<void> {
    await deps.state.permission.update((current) => ({
        ...current,
        pending: null,
    }));
}

export async function clearPermission($: EngineInterface): Promise<void> {
    await clearPermissionWith(createDeps($));
}
