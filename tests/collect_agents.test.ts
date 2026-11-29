/**
 * Agent collector: a spawn leaves the agent in state with its type, model and
 * start time, a tool call from that agent shows as its current action and is
 * cleared afterwards, and a report sets its end time. The spawn result reaches
 * the caller unchanged. Writes are captured through a stub of the state write.
 */
import type { AgentFacts, Args, On, ToolCall } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import { finishAgentToolWith } from '../src/signals/collect_agents';
import type { AgentsDeps } from '../src/signals/collect_agents';
import { createFakeState } from './support/fake_state';

const START = 5_000;
const AGENT_ID = 'agent-1';
const AGENT_MODEL = 'claude-test-model';

const SPAWN = {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
    tool_use_id: 'spawn-1',
    prompt: 'look around',
    description: 'scout',
    subagentType: 'Explore',
    provider: { kind: 'builtin' },
    parentModel: AGENT_MODEL,
    background: false,
    fork: false,
} as unknown as Args<'agent.spawn'>;

interface StateWrite {
    key: string;
    value: unknown;
}

function stubAgents(on: On): {
    latest: () => AgentFacts[];
    during: () => AgentFacts[];
} {
    let latest: AgentFacts[] = [];
    let during: AgentFacts[] = [];
    const held = new Map<string, unknown>();
    on('clock.now', () => ({ value: START }));
    on('state.get', (_api, e) => {
        const key = (e as unknown as StateWrite).key;
        return { value: { value: held.get(key), version: 1 } };
    });
    on('state.set', (_api, e) => {
        const write = e as unknown as StateWrite;
        held.set(write.key, write.value);
        if (write.key === 'agents') {
            latest = write.value as AgentFacts[];
        }
        return { value: { isSet: true, version: 1 } };
    });
    on('tool.call', () => {
        during = latest;
        return { result: 'ok' };
    });
    return { latest: () => latest, during: () => during };
}

const CALL_ID = 'call-1';
const CALL_TIME = 2_000;

function agentWithRunningCall(): AgentFacts {
    return {
        id: AGENT_ID,
        name: 'scout',
        type: 'Explore',
        model: AGENT_MODEL,
        startedAt: START,
        endedAt: null,
        currentTool: 'Bash',
        currentTarget: 'false',
        recent: [
            {
                id: CALL_ID,
                tool: 'Bash',
                target: 'false',
                state: 'running',
                startedAt: START,
                durationMs: null,
            },
        ],
    };
}

function feedEntry(status: ToolCall['status']): ToolCall {
    return {
        id: CALL_ID,
        at: START,
        turn: 1,
        agentId: AGENT_ID,
        tool: 'Bash',
        target: 'false',
        result: '',
        sinceTurnMs: null,
        durationMs: CALL_TIME,
        status,
        error: status === 'failed' ? 'exit 1' : null,
        fingerprint: 'Bash:false',
    };
}

async function finishWithFeed(
    status: ToolCall['status'],
): Promise<AgentFacts | undefined> {
    const deps: AgentsDeps = {
        state: createFakeState(),
        clock: {
            now: () => Promise.resolve(START + CALL_TIME),
            every: () => () => undefined,
            after: () => () => undefined,
        },
    };
    await deps.state.agents.update(() => [agentWithRunningCall()]);
    await deps.state.tools.update((tools) => ({
        ...tools,
        feed: [feedEntry(status)],
    }));
    const call = {
        agentId: AGENT_ID,
        // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
        tool_use_id: CALL_ID,
    } as unknown as Args<'tool.call'>;
    await finishAgentToolWith(deps, call);
    const agents = await deps.state.agents.get();
    return agents[0];
}

describe('finishAgentToolWith', () => {
    test('marks the call failed when its feed entry failed', async () => {
        const agent = await finishWithFeed('failed');
        expect(agent?.recent?.[0]?.state).toBe('failed');
        expect(agent?.recent?.[0]?.durationMs).toBe(CALL_TIME);
        expect(agent?.currentTool).toBeNull();
    });

    test('marks the call done when its feed entry succeeded', async () => {
        const agent = await finishWithFeed('ok');
        expect(agent?.recent?.[0]?.state).toBe('done');
    });
});

describe('collectAgents', () => {
    test('records a spawned agent and passes the result through', async ($, on) => {
        const seen = stubAgents(on);
        on('agent.spawn', () => ({ model: AGENT_MODEL, agentId: AGENT_ID }));
        const result = await $.agent.spawn(SPAWN);
        expect(result.agentId).toBe(AGENT_ID);
        const agent = seen.latest()[0];
        expect(agent?.id).toBe(AGENT_ID);
        expect(agent?.type).toBe('Explore');
        expect(agent?.model).toBe(AGENT_MODEL);
        expect(agent?.startedAt).toBe(START);
    });

    test('shows the current tool call and clears it after', async ($, on) => {
        const seen = stubAgents(on);
        on('agent.spawn', () => ({ model: AGENT_MODEL, agentId: AGENT_ID }));
        await $.agent.spawn(SPAWN);
        await $.tool.call({ tool: 'Bash', command: 'ls', agentId: AGENT_ID });
        expect(seen.during()[0]?.currentTool).toBe('Bash');
        expect(seen.during()[0]?.currentTarget).toBe('ls');
        expect(seen.latest()[0]?.currentTool).toBeNull();
    });

    test('files each call under its own agent, last eight only', async ($, on) => {
        const seen = stubAgents(on);
        on('agent.spawn', () => ({ model: AGENT_MODEL, agentId: AGENT_ID }));
        await $.agent.spawn(SPAWN);
        for (const n of ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']) {
            await $.tool.call({
                tool: 'Bash',
                command: `echo ${n}`,
                agentId: AGENT_ID,
            });
        }
        await $.tool.call({
            tool: 'Bash',
            command: 'other',
            agentId: 'agent-2',
        });
        await $.tool.call({ tool: 'Bash', command: 'main' });
        const agent = seen.latest()[0];
        const recent = agent?.recent ?? [];
        expect(agent?.spawnId).toBe('spawn-1');
        expect(recent.map((call) => call.target)).toEqual([
            'echo 2',
            'echo 3',
            'echo 4',
            'echo 5',
            'echo 6',
            'echo 7',
            'echo 8',
            'echo 9',
        ]);
        expect(recent.every((call) => call.state === 'done')).toBe(true);
        expect(recent.every((call) => call.durationMs === 0)).toBe(true);
    });

    test('sets the end time on a report', async ($, on) => {
        const seen = stubAgents(on);
        on('agent.spawn', () => ({ model: AGENT_MODEL, agentId: AGENT_ID }));
        on('agent.report', (_api, e) => ({ text: e.text }));
        await $.agent.spawn(SPAWN);
        await $.agent.report({
            agentId: AGENT_ID,
            subagentType: 'Explore',
            text: 'done',
            provider: { kind: 'builtin' },
            status: 'completed',
        } as unknown as Args<'agent.report'>);
        expect(seen.latest()[0]?.endedAt).toBe(START);
    });
});
