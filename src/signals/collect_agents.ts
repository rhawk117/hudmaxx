/**
 * Agent collector: records each spawned agent with its type, model and start
 * time, the tool it is running right now, and when it reported. The engine
 * results are never touched. Nothing here draws.
 */
import type { AgentSpawnResult, Args, EngineInterface } from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { createState } from '../adapter/state';
import type { AgentFacts, HudState as State } from '../adapter/state';
import { toolTarget } from './tool_target';

export const AGENTS_LIMIT = 30;

const TARGET_COLUMNS = 80;
const ENVELOPE_KEYS = new Set(['tool', 'tool_use_id', 'agentId']);

export interface AgentsDeps {
    state: State;
    clock: Clock;
}

function createDeps($: EngineInterface): AgentsDeps {
    return {
        state: createState($),
        clock: createClock($),
    };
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

export async function recordAgentSpawn(
    $: EngineInterface,
    e: Args<'agent.spawn'>,
    result: AgentSpawnResult,
): Promise<void> {
    try {
        const agentId = result.agentId;
        if (agentId === undefined) {
            return;
        }
        const deps = createDeps($);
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
            [...current, entry].slice(-AGENTS_LIMIT),
        );
    } catch {
        // NOTE:: bookkeeping must never change or lose the spawn result.
    }
}

export async function recordAgentReport(
    $: EngineInterface,
    e: Args<'agent.report'>,
): Promise<void> {
    try {
        const deps = createDeps($);
        const endedAt = await deps.clock.now();
        await patchAgent(deps, e.agentId, {
            endedAt,
            currentTool: null,
            currentTarget: null,
        });
    } catch {
        // NOTE:: a collector that throws must never break the engine.
    }
}

export async function beginAgentTool(
    $: EngineInterface,
    e: Args<'tool.call'>,
): Promise<void> {
    try {
        const record = e as unknown as Record<string, unknown>;
        const agentId = record.agentId;
        if (typeof agentId !== 'string') {
            return;
        }
        const input = Object.fromEntries(
            Object.entries(record).filter(([key]) => !ENVELOPE_KEYS.has(key)),
        );
        await patchAgent(createDeps($), agentId, {
            currentTool: String(record.tool),
            currentTarget: toolTarget(
                String(record.tool),
                input,
                TARGET_COLUMNS,
            ),
        });
    } catch {
        // NOTE:: a collector that throws must never break a tool call.
    }
}

export async function finishAgentTool(
    $: EngineInterface,
    e: Args<'tool.call'>,
): Promise<void> {
    try {
        const agentId = (e as unknown as Record<string, unknown>).agentId;
        if (typeof agentId !== 'string') {
            return;
        }
        await patchAgent(createDeps($), agentId, {
            currentTool: null,
            currentTarget: null,
        });
    } catch {
        // NOTE:: a collector that throws must never break a tool call.
    }
}
