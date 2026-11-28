/**
 * Ticker: a session start leaves one one-second timer that writes the tick
 * atom. The state writes are captured through a stub of the state write.
 */
import type { EngineInterface, On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

import { runHandler, TICK_MS } from '../src/signals/ticker';

interface TickWrite {
    key?: string;
    value: { at?: number };
}

function stubTick(on: On): {
    clock: ReturnType<typeof mock.clock>;
    writes: number[];
} {
    const writes: number[] = [];
    const clock = mock.clock(on, { now: 5000 });
    on('classic.SessionStart', () => ({}));
    on('session.version', () => ({ value: { version: '1' } }));
    on('session.model', () => ({ value: 'm' }));
    on('state.get', () => ({ value: { value: undefined, version: 1 } }));
    on('state.set', (_api, e) => {
        const write = e as unknown as TickWrite;
        if (typeof write.value.at === 'number') {
            writes.push(write.value.at);
        }
        return { value: { isSet: true, version: 1 } };
    });
    return { clock, writes };
}

describe('ticker', () => {
    test('writes the clock time again after each second', async ($, on) => {
        const seen = stubTick(on);
        await $.classic.SessionStart({ source: 'startup' });
        await seen.clock.advance(TICK_MS);
        expect(seen.writes).toEqual([5000 + TICK_MS]);
        await seen.clock.advance(TICK_MS);
        expect(seen.writes).toEqual([5000 + TICK_MS, 5000 + 2 * TICK_MS]);
    });

    test('a second session start leaves one timer running', async ($, on) => {
        const seen = stubTick(on);
        await $.classic.SessionStart({ source: 'startup' });
        await $.classic.SessionStart({ source: 'clear' });
        await seen.clock.advance(TICK_MS);
        expect(seen.writes).toHaveLength(1);
    });

    test('a handler that throws does not stop the next tick', async ($, on) => {
        const seen = stubTick(on);
        await $.classic.SessionStart({ source: 'startup' });
        await seen.clock.advance(TICK_MS);
        await expect(
            runHandler($ as unknown as EngineInterface, () =>
                Promise.reject(new Error('handler failed')),
            ),
        ).resolves.toBeUndefined();
        await seen.clock.advance(TICK_MS);
        expect(seen.writes).toHaveLength(2);
    });
});
