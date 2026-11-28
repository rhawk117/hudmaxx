/**
 * Agent collector: records each spawned agent with its type, model and start
 * time, the id of the call that spawned it, the tool it is running right now,
 * its last eight tool calls, and when it reported. The engine
 * results are never touched. Nothing here draws.
 */
import type { AgentSpawnResult, Args, EngineInterface } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';
import { MAX_AGENTS, MAX_AGENT_CALLS } from '../adapter/state';
import type { AgentCall, AgentFacts } from '../adapter/state';
import { toolTarget } from './tool_target';

const TARGET_COLUMNS = 80;
const ENVELOPE_KEYS = new Set(['tool', 'tool_use_id', 'agentId']);

export type AgentsDeps = Pick<Deps, 'state' | 'clock'>;

async function changeAgent(
    deps: AgentsDeps,
    id: string,
    change: (agent: AgentFacts) => AgentFacts,
): Promise<void> {
    await deps.state.agents.update((current) =>
        current.map((agent) => (agent.id === id ? change(agent) : agent)),
    );
}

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
        spawnId: e.tool_use_id,
        recent: [],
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
    const tool = String(record.tool);
    const target = toolTarget(tool, input, TARGET_COLUMNS);
    const call: AgentCall = {
        id: String(record.tool_use_id),
        tool,
        target,
        state: 'running',
        startedAt: await deps.clock.now(),
        durationMs: null,
    };
    await changeAgent(deps, agentId, (agent) => ({
        ...agent,
        currentTool: tool,
        currentTarget: target,
        recent: [...(agent.recent ?? []), call].slice(-MAX_AGENT_CALLS),
    }));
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
    const record = e as unknown as Record<string, unknown>;
    const agentId = record.agentId;
    if (typeof agentId !== 'string') {
        return;
    }
    const callId = String(record.tool_use_id);
    const now = await deps.clock.now();
    const { feed } = await deps.state.tools.get();
    const failed = feed.some(
        (entry) => entry.id === callId && entry.status === 'failed',
    );
    await changeAgent(deps, agentId, (agent) => ({
        ...agent,
        currentTool: null,
        currentTarget: null,
        recent: (agent.recent ?? []).map((call) =>
            call.id === callId
                ? {
                      ...call,
                      state: failed ? 'failed' : 'done',
                      durationMs: now - call.startedAt,
                  }
                : call,
        ),
    }));
}

export async function finishAgentTool(
    $: EngineInterface,
    e: Args<'tool.call'>,
): Promise<void> {
    await finishAgentToolWith(createDeps($), e);
}
