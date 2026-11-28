/**
 * Smoke test: the mod registers and survives a turn start, and its turn hook
 * ran: the turn number in state is 1.
 */
import { expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';

interface StateWrite {
    key: string;
    value?: unknown;
}

function isStateWrite(e: unknown): e is StateWrite {
    return typeof e === 'object' && e !== null && 'key' in e;
}

function isTurn(value: unknown): value is typeof defaults.turn {
    return typeof value === 'object' && value !== null && 'number' in value;
}

test('registers the mod and starts a turn', async ($, on) => {
    const held = new Map<string, unknown>(Object.entries(defaults));
    on('turn.start', () => ({ turnId: 'smoke-1' }));
    on('clock.now', () => ({ value: 1 }));
    on('state.get', (_api, e) => {
        const key = isStateWrite(e) ? e.key : '';
        return { value: { value: held.get(key), version: 1 } };
    });
    on('state.set', (_api, e) => {
        if (isStateWrite(e)) {
            held.set(e.key, e.value);
        }
        return { value: { isSet: true, version: 1 } };
    });
    await $.turn.start({ text: 'hi', turnId: 'smoke-1' });
    const turn = held.get('turn');
    expect(isTurn(turn) ? turn.number : null).toBe(1);
});
