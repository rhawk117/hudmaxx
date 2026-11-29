/**
 * Turn collector: a turn start and a turn complete leave the turn number, its
 * start time and its wall time in state. The cores run against in-memory
 * deps, so no engine stub is involved.
 */
import type { TurnCompleteInput } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import {
    recordTurnCompleteWith,
    recordTurnStartWith,
} from '../src/signals/collect_turn';
import { createFakeDeps } from './support/fake_deps';

const START = 1_000;
const WALL_MS = 2_500;

const COMPLETE: TurnCompleteInput = {
    answer: '',
    durationMs: 1,
    isAborted: false,
    turnId: 't1',
    reason: 'answer',
};

describe('collectTurn', () => {
    test('records number, start time and wall time', async () => {
        const deps = createFakeDeps({ now: START });
        await recordTurnStartWith(deps, { text: 'hi', turnId: 't1' });
        const started = await deps.state.turn.get();
        expect(started.number).toBe(1);
        expect(started.startedAt).toBe(START);
        expect(started.turnId).toBe('t1');
        expect(started.isRunning).toBe(true);
        deps.setTime(START + WALL_MS);
        await recordTurnCompleteWith(deps, COMPLETE);
        const done = await deps.state.turn.get();
        expect(done.isRunning).toBe(false);
        expect(done.lastWallMs).toBe(WALL_MS);
        expect(done.totalWallMs).toBe(WALL_MS);
    });

    test('a second turn increments the number', async () => {
        const deps = createFakeDeps({ now: START });
        await recordTurnStartWith(deps, { text: 'one', turnId: 't1' });
        await recordTurnStartWith(deps, { text: 'two', turnId: 't2' });
        const turn = await deps.state.turn.get();
        expect(turn.number).toBe(2);
        expect(turn.turnId).toBe('t2');
    });

    test('a subagent turn leaves the turn atom unchanged', async () => {
        const deps = createFakeDeps({ now: START });
        await recordTurnStartWith(deps, { text: 'main', turnId: 't1' });
        const before = await deps.state.turn.get();
        await recordTurnStartWith(deps, {
            text: 'sub',
            turnId: 's1',
            agentId: 'agent-1',
        });
        expect(await deps.state.turn.get()).toEqual(before);
        deps.setTime(START + WALL_MS);
        await recordTurnCompleteWith(deps, { ...COMPLETE, agentId: 'agent-1' });
        expect(await deps.state.turn.get()).toEqual(before);
    });

    test('a complete with no recorded start uses the engine duration', async () => {
        const deps = createFakeDeps({ now: START });
        await recordTurnCompleteWith(deps, {
            ...COMPLETE,
            durationMs: WALL_MS,
        });
        expect((await deps.state.turn.get()).lastWallMs).toBe(WALL_MS);
    });
});
