/**
 * Hub catch: when the collectors the hub calls fail, because the state they
 * read and write rejects, the tool reply and the spawn result still reach the
 * caller unchanged, and a failure of the engine's own next(e) still reaches
 * the caller.
 */
import type { Args, On } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

const AGENT_ID = 'agent-1';

const SPAWN = {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
    tool_use_id: 'spawn-1',
    prompt: 'look around',
    description: 'scout',
    subagentType: 'Explore',
    provider: { kind: 'builtin' },
    parentModel: 'claude-test-model',
    background: false,
    fork: false,
} as unknown as Args<'agent.spawn'>;

function captureDebug(on: On): string[] {
    const lines: string[] = [];
    on('ui.log', (_$, e) => {
        lines.push(e.text);
        return { value: undefined };
    });
    return lines;
}

function nullState(on: On): void {
    on('clock.now', () => ({ value: 1 }));
    // NOTE:: a denied read makes the collectors that read a slot throw
    on('state.get', () => ({ deny: 'state read denied' }));
}

function breakState(on: On): void {
    on('clock.now', () => ({ value: 1 }));
    on('state.get', () => {
        throw new Error('state read failed');
    });
    on('state.set', () => {
        throw new Error('state write failed');
    });
}

const CHECK = {
    tool: 'Bash',
    input: { command: 'ls' },
    // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
    tool_use_id: 'check-1',
    approver: 'person' as const,
    isReadOnly: true as const,
};

describe('hub catch', () => {
    test('a throwing collector in tool.call leaves exactly one debug line', async ($, on) => {
        const lines = captureDebug(on);
        nullState(on);
        const reply = { result: 'ok' };
        on('tool.call', () => reply);
        const got = await $.tool.call({ tool: 'Bash', command: 'ls' });
        const named = lines.filter((line) =>
            line.includes('hudmaxx beginToolCall:'),
        );
        expect(named).toHaveLength(1);
        expect(got).toEqual(reply);
    });

    test('a throwing collector in tool.check leaves exactly one debug line', async ($, on) => {
        const lines = captureDebug(on);
        nullState(on);
        const verdict = { decision: 'ask' as const };
        on('tool.check', () => verdict);
        const got = await $.tool.check(CHECK);
        const named = lines.filter((line) =>
            line.includes('hudmaxx recordPermissionAsk:'),
        );
        expect(named).toHaveLength(1);
        expect(got).toEqual(verdict);
    });

    test('a guarded collector in tool.call leaves the reply unchanged', async ($, on) => {
        breakState(on);
        const reply = { result: 'ok' };
        on('tool.call', () => reply);
        const got = await $.tool.call({ tool: 'Bash', command: 'ls' });
        expect(got).toEqual(reply);
    });

    test('a guarded collector in tool.check leaves the verdict unchanged', async ($, on) => {
        breakState(on);
        const verdict = { decision: 'allow' as const };
        on('tool.check', () => verdict);
        const got = await $.tool.check(CHECK);
        expect(got).toEqual(verdict);
    });

    test('a failing collector leaves the tool reply unchanged', async ($, on) => {
        breakState(on);
        const reply = { result: 'ok' };
        on('tool.call', () => reply);
        const got = await $.tool.call({ tool: 'Bash', command: 'ls' });
        expect(got).toEqual(reply);
    });

    test('a failing collector leaves the spawn result unchanged', async ($, on) => {
        breakState(on);
        const result = { model: 'claude-test-model', agentId: AGENT_ID };
        on('agent.spawn', () => result);
        const got = await $.agent.spawn(SPAWN);
        expect(got).toEqual(result);
    });

    test('a failure of next(e) itself still reaches the caller', async ($, on) => {
        breakState(on);
        on('tool.call', () => {
            throw new Error('tool exploded');
        });
        await expect(
            $.tool.call({ tool: 'Bash', command: 'ls' }),
        ).rejects.toThrow('no implementation for tool.call');
    });
});
