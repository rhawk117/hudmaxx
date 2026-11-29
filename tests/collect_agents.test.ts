/**
 * Agent collector: a spawn leaves the agent in state with its type, model and
 * start time, a tool call from that agent shows as its current action and is
 * cleared afterwards, and a report sets its end time. The spawn result reaches
 * the caller unchanged. The cores run against in-memory deps; one hook test
 * checks the spawn result passes through.
 */
import type { AgentFacts, AgentSpawnResult, Args, ToolCall } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

import {
    beginAgentToolWith,
    finishAgentToolWith,
    recordAgentReportWith,
    recordAgentSpawnWith,
} from '../src/signals/collect_agents';
import { createFakeDeps } from './support/fake_deps';
import type { FakeDeps } from './support/fake_deps';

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
    const deps = createFakeDeps({ now: START + CALL_TIME });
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

const SPAWNED = {
    model: AGENT_MODEL,
    agentId: AGENT_ID,
} as unknown as AgentSpawnResult;

async function spawned(): Promise<FakeDeps> {
    const deps = createFakeDeps({ now: START });
    await recordAgentSpawnWith(deps, SPAWN, SPAWNED);
    return deps;
}

function bashCall(
    command: string,
    id: string,
    agentId?: string,
): Args<'tool.call'> {
    return {
        tool: 'Bash',
        command,
        agentId,
        // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
        tool_use_id: id,
    } as unknown as Args<'tool.call'>;
}

async function runCall(
    deps: FakeDeps,
    call: Args<'tool.call'>,
): Promise<AgentFacts[]> {
    await beginAgentToolWith(deps, call);
    const during = await deps.state.agents.get();
    await finishAgentToolWith(deps, call);
    return during;
}

describe('collectAgents', () => {
    test('records a spawned agent', async () => {
        const deps = await spawned();
        const agent = (await deps.state.agents.get())[0];
        expect(agent?.id).toBe(AGENT_ID);
        expect(agent?.type).toBe('Explore');
        expect(agent?.model).toBe(AGENT_MODEL);
        expect(agent?.startedAt).toBe(START);
    });

    test('a spawn with no agent id records nothing', async () => {
        const deps = createFakeDeps({ now: START });
        await recordAgentSpawnWith(deps, SPAWN, { model: AGENT_MODEL });
        expect(await deps.state.agents.get()).toEqual([]);
    });

    test('shows the current tool call and clears it after', async () => {
        const deps = await spawned();
        const during = await runCall(deps, bashCall('ls', 'c1', AGENT_ID));
        expect(during[0]?.currentTool).toBe('Bash');
        expect(during[0]?.currentTarget).toBe('ls');
        expect((await deps.state.agents.get())[0]?.currentTool).toBeNull();
    });

    test('files each call under its own agent, last eight only', async () => {
        const deps = await spawned();
        for (const n of ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']) {
            await runCall(deps, bashCall(`echo ${n}`, `c${n}`, AGENT_ID));
        }
        await runCall(deps, bashCall('other', 'o1', 'agent-2'));
        await runCall(deps, bashCall('main', 'm1'));
        const agent = (await deps.state.agents.get())[0];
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

    test('sets the end time on a report', async () => {
        const deps = await spawned();
        deps.setTime(START + CALL_TIME);
        await recordAgentReportWith(deps, {
            agentId: AGENT_ID,
            subagentType: 'Explore',
            text: 'done',
            provider: { kind: 'builtin' },
            status: 'completed',
        } as unknown as Args<'agent.report'>);
        expect((await deps.state.agents.get())[0]?.endedAt).toBe(
            START + CALL_TIME,
        );
    });
});

describe('the spawn hook', () => {
    test('passes the spawn result through', async ($, on) => {
        mock.clock(on, { now: START });
        on('agent.spawn', () => ({ model: AGENT_MODEL, agentId: AGENT_ID }));
        const result = await $.agent.spawn(SPAWN);
        expect(result.agentId).toBe(AGENT_ID);
    });
});
