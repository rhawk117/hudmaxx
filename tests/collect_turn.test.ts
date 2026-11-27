/**
 * Turn collector: a turn start and a turn complete leave the turn number, its
 * start time and its wall time in state. The kit answers $.state only inside
 * hooks, so writes are captured through a stub of the state write and the
 * clock is driven by a stub of the clock read.
 */
import type { On, TurnCompleteInput, TurnState } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

const START = 1_000;
const WALL_MS = 2_500;

const COMPLETE: TurnCompleteInput = {
    answer: '',
    durationMs: 1,
    isAborted: false,
    turnId: 't1',
    reason: 'answer',
};

interface StateWrite {
    key: string;
    value: unknown;
}

function stubTurn(on: On): {
    latest: () => TurnState | null;
    setTime: (ms: number) => void;
} {
    let now = START;
    let latest: TurnState | null = null;
    const held = new Map<string, unknown>();
    on('turn.start', (_api, e) => ({ turnId: e.turnId }));
    on('turn.complete', () => ({ text: '' }));
    on('clock.now', () => ({ value: now }));
    on('state.get', (_api, e) => {
        const key = (e as unknown as StateWrite).key;
        return { value: { value: held.get(key), version: 1 } };
    });
    on('state.set', (_api, e) => {
        const write = e as unknown as StateWrite;
        held.set(write.key, write.value);
        if (write.key === 'turn') {
            latest = write.value as TurnState;
        }
        return { value: { isSet: true, version: 1 } };
    });
    return {
        latest: () => latest,
        setTime: (ms) => {
            now = ms;
        },
    };
}

describe('collectTurn', () => {
    test('records number, start time and wall time', async ($, on) => {
        const seen = stubTurn(on);
        await $.turn.start({ text: 'hi', turnId: 't1' });
        expect(seen.latest()?.number).toBe(1);
        expect(seen.latest()?.startedAt).toBe(START);
        expect(seen.latest()?.turnId).toBe('t1');
        expect(seen.latest()?.isRunning).toBe(true);
        seen.setTime(START + WALL_MS);
        await $.turn.complete(COMPLETE);
        expect(seen.latest()?.isRunning).toBe(false);
        expect(seen.latest()?.lastWallMs).toBe(WALL_MS);
        expect(seen.latest()?.totalWallMs).toBe(WALL_MS);
    });

    test('a second turn increments the number', async ($, on) => {
        const seen = stubTurn(on);
        await $.turn.start({ text: 'one', turnId: 't1' });
        await $.turn.start({ text: 'two', turnId: 't2' });
        expect(seen.latest()?.number).toBe(2);
        expect(seen.latest()?.turnId).toBe('t2');
    });

    test('a subagent turn leaves the turn atom unchanged', async ($, on) => {
        const seen = stubTurn(on);
        await $.turn.start({ text: 'main', turnId: 't1' });
        const before = seen.latest();
        await $.turn.start({ text: 'sub', turnId: 's1', agentId: 'agent-1' });
        expect(seen.latest()).toEqual(before);
        seen.setTime(START + WALL_MS);
        await $.turn.complete({ ...COMPLETE, agentId: 'agent-1' });
        expect(seen.latest()).toEqual(before);
    });
});
