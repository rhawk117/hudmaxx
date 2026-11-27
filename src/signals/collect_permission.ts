/**
 * Permission collector: records the permission prompt that is open and counts
 * the approvals. A tool.check ask is stored as pending and not open, because
 * in auto mode the mode answers and no dialog opens; the record turns open
 * only when classic.PermissionRequest fires for the same tool. When the call
 * ends the record is cleared, and an approval is counted only when the prompt
 * was open and the call ran. Nothing here draws or decides.
 */
import type { Args, EngineInterface, ToolCheckResult } from 'claude-code';

import { createState } from '../adapter/state';
import type {
    AgentFacts,
    HudState as State,
    PendingPermission,
    ToolCall,
} from '../adapter/state';
import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { explainTool } from './explain_command';
import { fingerprint } from './fingerprint';
import type { ToolOutcome } from './collect_tools';
import { toolTarget } from './tool_target';

const SUMMARY_COLUMNS = 80;

export interface PermissionDeps {
    state: State;
    clock: Clock;
}

interface Earlier {
    count: number;
    lastAt: number | null;
}

function createDeps($: EngineInterface): PermissionDeps {
    return {
        state: createState($),
        clock: createClock($),
    };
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

export async function recordPermissionAsk(
    $: EngineInterface,
    e: Args<'tool.check'>,
    verdict: ToolCheckResult,
): Promise<void> {
    try {
        if (verdict.decision !== 'ask' || e.tool_use_id === undefined) {
            return;
        }
        const deps = createDeps($);
        const pending = await buildPending(deps, e, verdict);
        await deps.state.permission.update((current) => ({
            ...current,
            pending,
        }));
    } catch {
        // NOTE:: a collector that throws must never change a permission verdict.
    }
}

export async function openPermission(
    $: EngineInterface,
    e: Args<'classic.PermissionRequest'>,
): Promise<void> {
    try {
        const { state } = createDeps($);
        await state.permission.update((current) => {
            const { pending } = current;
            if (pending === null) {
                return current;
            }
            if (pending.tool !== e.tool_name) {
                return current;
            }
            return { ...current, pending: { ...pending, open: true } };
        });
    } catch {
        // NOTE:: a collector that throws must never change a permission verdict.
    }
}

export async function settlePermission(
    $: EngineInterface,
    e: Args<'tool.call'>,
    outcome: ToolOutcome,
): Promise<void> {
    try {
        const { state } = createDeps($);
        const approved = isClean(outcome);
        await state.permission.update((current) => {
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
    } catch {
        // NOTE:: a collector that throws must never change a tool result.
    }
}

export async function clearPermission($: EngineInterface): Promise<void> {
    try {
        const { state } = createDeps($);
        await state.permission.update((current) => ({
            ...current,
            pending: null,
        }));
    } catch {
        // NOTE:: a collector that throws must never break a turn.
    }
}
