/**
 * Ticker: one one-second timer, started at session start, that writes the
 * current time to the tick atom so surfaces that read it redraw. Nothing here
 * draws.
 */
import type { EngineInterface } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';
import { guarded } from '../adapter/guard';

export const TICK_MS = 1000;

export type TickHandler = () => Promise<void>;

export type TickerDeps = Pick<Deps, 'state' | 'clock'>;

// NOTE:: a second session start must cancel the first timer.
let cancelTimer: (() => void) | null = null;

export async function runHandler(
    $: EngineInterface,
    onTick: TickHandler | null,
): Promise<void> {
    await guarded($, 'tickHandler', async () => {
        await onTick?.();
    });
}

export function startTickerWith(
    deps: TickerDeps,
    $: EngineInterface,
    onTick: TickHandler | null,
): void {
    cancelTimer?.();
    cancelTimer = null;
    const { state, clock } = deps;
    // oxlint-disable-next-line unicorn/no-array-callback-reference -- Clock.every is a timer, not an array method
    const cancel = clock.every(TICK_MS, () => {
        void (async () => {
            const wrote = await guarded($, 'tickWrite', async () => {
                const at = await clock.now();
                await state.tick.update(() => ({ at }));
                return true;
            });
            if (wrote === null) {
                cancel();
                return;
            }
            await runHandler($, onTick);
        })();
    });
    cancelTimer = cancel;
}

export function startTicker(
    $: EngineInterface,
    onTick: TickHandler | null,
): void {
    startTickerWith(createDeps($), $, onTick);
}
