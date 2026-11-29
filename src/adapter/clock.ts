/**
 * Clock adapter: time and timers behind a small interface. createClock
 * captures the API object, so everything built on it follows the host clock
 * and the test kit's mocked clock. Timers return a cancel function.
 */
import type { EngineInterface } from 'claude-code';

export interface Clock {
    now: () => Promise<number>;
    every: (ms: number, fn: () => void) => () => void;
    after: (ms: number, fn: () => void) => () => void;
}

export function createClock($: Pick<EngineInterface, 'clock'>): Clock {
    function now(): Promise<number> {
        return $.clock.now();
    }

    function every(ms: number, fn: () => void): () => void {
        const timer = $.clock.every(ms, fn);
        return () => {
            timer.cancel();
        };
    }

    function after(ms: number, fn: () => void): () => void {
        const timer = $.clock.after(ms, fn);
        return () => {
            timer.cancel();
        };
    }

    return { now, every, after };
}
