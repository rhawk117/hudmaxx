/**
 * State contract: every atom reads its default in a fresh session and an
 * update through the adapter is visible to the next read. The kit answers
 * $.state only for hooks of the module under test, so these tests drive the
 * adapter through an in-memory stand-in for $.state.
 */
import { describe, expect, test } from 'claude-code/testing';
import type { StateDollar } from 'claude-code';

import { createState, defaults } from '../src/adapter/state';
import type { StateKey } from '../src/adapter/state';

interface Held {
    value: unknown;
    version: number;
}

function fakeDollar(): StateDollar {
    const held = new Map<string, Held>();
    const state = {
        get: (ref: { key: string }) => {
            return Promise.resolve(
                held.get(ref.key) ?? { value: undefined, version: 0 },
            );
        },
        set: (
            ref: { key: string },
            value: unknown,
            options?: { ifVersion?: number },
        ) => {
            const current = held.get(ref.key) ?? {
                value: undefined,
                version: 0,
            };
            if (
                options?.ifVersion !== undefined &&
                options.ifVersion !== current.version
            ) {
                return Promise.resolve({
                    isSet: false,
                    version: current.version,
                });
            }
            held.set(ref.key, { value, version: current.version + 1 });
            return Promise.resolve({
                isSet: true,
                version: current.version + 1,
            });
        },
    };
    // NOTE:: the stand-in implements only the two $.state calls the adapter makes.
    return { state } as unknown as StateDollar;
}

describe('state adapter', () => {
    test('every atom reads its default in a fresh session', async () => {
        const state = createState(fakeDollar());
        const keys = Object.keys(defaults) as StateKey[];
        for (const key of keys) {
            expect(await state[key].get()).toEqual(defaults[key]);
        }
    });

    test('an update is visible to the next read', async () => {
        const state = createState(fakeDollar());
        await state.turn.update((turn) => ({
            ...turn,
            number: turn.number + 1,
        }));
        await state.pane.update((pane) => ({ ...pane, tab: 'cache' }));
        expect((await state.turn.get()).number).toBe(1);
        expect((await state.pane.get()).tab).toBe('cache');
    });

    test('persist holds no session id until one is written', async () => {
        const state = createState(fakeDollar());
        expect((await state.persist.get()).sessionId).toBeNull();
        await state.persist.update(() => ({ sessionId: 's1' }));
        expect((await state.persist.get()).sessionId).toBe('s1');
    });

    test('tick reads zero before any write and returns the written time', async () => {
        const state = createState(fakeDollar());
        expect(await state.tick.get()).toEqual({ at: 0 });
        await state.tick.update(() => ({ at: 1234 }));
        expect((await state.tick.get()).at).toBe(1234);
    });
});
