/**
 * Agent collector: records each spawned agent with its type, model and start
 * time, the tool it is running right now, and when it reported. The engine
 * results are never touched. Nothing here draws.
 */
import type { AgentSpawnResult, Args, EngineInterface } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';
import { MAX_AGENTS } from '../adapter/state';
import type { AgentFacts } from '../adapter/state';
import { toolTarget } from './tool_target';

const TARGET_COLUMNS = 80;
const ENVELOPE_KEYS = new Set(['tool', 'tool_use_id', 'agentId']);

export type AgentsDeps = Pick<Deps, 'state' | 'clock'>;

async function patchAgent(
    deps: AgentsDeps,
    id: string,
    patch: Partial<AgentFacts>,
): Promise<void> {
    await deps.state.agents.update((current) =>
        current.map((agent) =>
            agent.id === id ? { ...agent, ...patch } : agent,
        ),
    );
}

export async function recordAgentSpawnWith(
    deps: AgentsDeps,
    e: Args<'agent.spawn'>,
    result: AgentSpawnResult,
): Promise<void> {
    const agentId = result.agentId;
    if (agentId === undefined) {
        return;
    }
    const startedAt = await deps.clock.now();
    const entry: AgentFacts = {
        id: agentId,
        name: e.description,
        type: e.subagentType,
        model: result.model,
        startedAt,
        endedAt: null,
        currentTool: null,
        currentTarget: null,
    };
    await deps.state.agents.update((current) =>
        [...current, entry].slice(-MAX_AGENTS),
    );
}

export async function recordAgentSpawn(
    $: EngineInterface,
    e: Args<'agent.spawn'>,
    result: AgentSpawnResult,
): Promise<void> {
    await recordAgentSpawnWith(createDeps($), e, result);
}

export async function recordAgentReportWith(
    deps: AgentsDeps,
    e: Args<'agent.report'>,
): Promise<void> {
    const endedAt = await deps.clock.now();
    await patchAgent(deps, e.agentId, {
        endedAt,
        currentTool: null,
        currentTarget: null,
    });
}

export async function recordAgentReport(
    $: EngineInterface,
    e: Args<'agent.report'>,
): Promise<void> {
    await recordAgentReportWith(createDeps($), e);
}

export async function beginAgentToolWith(
    deps: AgentsDeps,
    e: Args<'tool.call'>,
): Promise<void> {
    const record = e as unknown as Record<string, unknown>;
    const agentId = record.agentId;
    if (typeof agentId !== 'string') {
        return;
    }
    const input = Object.fromEntries(
        Object.entries(record).filter(([key]) => !ENVELOPE_KEYS.has(key)),
    );
    await patchAgent(deps, agentId, {
        currentTool: String(record.tool),
        currentTarget: toolTarget(String(record.tool), input, TARGET_COLUMNS),
    });
}

export async function beginAgentTool(
    $: EngineInterface,
    e: Args<'tool.call'>,
): Promise<void> {
    await beginAgentToolWith(createDeps($), e);
}

export async function finishAgentToolWith(
    deps: AgentsDeps,
    e: Args<'tool.call'>,
): Promise<void> {
    const agentId = (e as unknown as Record<string, unknown>).agentId;
    if (typeof agentId !== 'string') {
        return;
    }
    await patchAgent(deps, agentId, {
        currentTool: null,
        currentTarget: null,
    });
}

export async function finishAgentTool(
    $: EngineInterface,
    e: Args<'tool.call'>,
): Promise<void> {
    await finishAgentToolWith(createDeps($), e);
}
