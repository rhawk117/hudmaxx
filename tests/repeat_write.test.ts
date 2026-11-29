/**
 * Repeat write: a second start replaces the first timer, a failed write
 * cancels the timer and skips the after step, and stop cancels it.
 */
import type { EngineInterface } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import type { Clock } from '../src/adapter/clock';
import {
    repeatWrite,
    stopRepeat,
    timerSlot,
} from '../src/signals/repeat_write';

interface Beat {
    fire: () => void;
    isCancelled: boolean;
}

function handClock(): { clock: Clock; beats: Beat[] } {
    const beats: Beat[] = [];
    const clock: Clock = {
        now: () => Promise.resolve(0),
        every: (_ms, fn) => {
            const beat: Beat = { fire: fn, isCancelled: false };
            beats.push(beat);
            return () => {
                beat.isCancelled = true;
            };
        },
        after: () => () => undefined,
    };
    return { clock, beats };
}

const TICKS = 10;

// NOTE:: the stand-in implements only the log a failed write calls.
const HOST = { ui: { log: () => undefined } } as unknown as Pick<
    EngineInterface,
    'ui'
>;

async function settle(): Promise<void> {
    for (let tick = 0; tick < TICKS; tick += 1) {
        await Promise.resolve();
    }
}

describe('repeater', () => {
    test('a second start cancels the first timer', () => {
        const { clock, beats } = handClock();
        const slot = timerSlot();
        const spec = {
            clock,
            ms: 10,
            label: 'w',
            write: () => Promise.resolve(),
        };
        repeatWrite(HOST, slot, spec);
        repeatWrite(HOST, slot, spec);
        expect(beats.map((beat) => beat.isCancelled)).toEqual([true, false]);
        stopRepeat(slot);
        expect(beats[1]?.isCancelled).toBe(true);
    });

    test('a good write runs the after step, a failed one cancels', async () => {
        const { clock, beats } = handClock();
        const slot = timerSlot();
        let fail = false;
        let after = 0;
        repeatWrite(HOST, slot, {
            clock,
            ms: 10,
            label: 'w',
            write: () =>
                fail
                    ? Promise.reject(new Error('write failed'))
                    : Promise.resolve(),
            after: () => {
                after += 1;
                return Promise.resolve();
            },
        });
        beats[0]?.fire();
        await settle();
        expect(after).toBe(1);
        fail = true;
        beats[0]?.fire();
        await settle();
        expect(after).toBe(1);
        expect(beats[0]?.isCancelled).toBe(true);
    });
});
