/**
 * Ticker: one one-second timer, started at session start, that writes the
 * current time to the tick atom so surfaces that read it redraw. Nothing here
 * draws.
 */
import type { EngineInterface } from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { createState } from '../adapter/state';
import type { HudState as State } from '../adapter/state';

export const TICK_MS = 1000;

export type TickHandler = () => Promise<void>;

export interface TickerDeps {
    state: State;
    clock: Clock;
}

// NOTE:: a second session start must cancel the first timer.
let cancelTimer: (() => void) | null = null;

function createDeps($: EngineInterface): TickerDeps {
    return {
        state: createState($),
        clock: createClock($),
    };
}

export async function runHandler(onTick: TickHandler | null): Promise<void> {
    try {
        await onTick?.();
    } catch {
        // NOTE:: a handler failure must never cancel the timer.
    }
}

export function startTicker(
    $: EngineInterface,
    onTick: TickHandler | null,
): void {
    cancelTimer?.();
    cancelTimer = null;
    try {
        const { state, clock } = createDeps($);
        // oxlint-disable-next-line unicorn/no-array-callback-reference -- Clock.every is a timer, not an array method
        const cancel = clock.every(TICK_MS, () => {
            void (async () => {
                try {
                    const at = await clock.now();
                    await state.tick.update(() => ({ at }));
                } catch {
                    cancel();
                    return;
                }
                await runHandler(onTick);
            })();
        });
        cancelTimer = cancel;
    } catch {
        // NOTE:: a ticker that fails to start must never break the session.
    }
}
