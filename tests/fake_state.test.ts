/**
 * Fake state: a get after an update returns the changed value, a fresh fake
 * starts from the defaults, and two fakes share no data.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { createFakeState } from './support/fake_state';

describe('createFakeState', () => {
    test('a get after an update returns the changed value', async () => {
        const state = createFakeState();
        expect(await state.turn.get()).toEqual(defaults.turn);
        await state.turn.update((turn) => ({ ...turn, number: 7 }));
        expect((await state.turn.get()).number).toBe(7);
    });

    test('two fake states share no data', async () => {
        const first = createFakeState();
        const second = createFakeState();
        await first.agents.update((agents) => [...agents]);
        await first.tick.update(() => ({ at: 99 }));
        expect((await second.tick.get()).at).toBe(0);
        expect(defaults.tick.at).toBe(0);
    });
});
