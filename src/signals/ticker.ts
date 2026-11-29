/**
 * Ticker: one one-second timer, started at session start, that writes the
 * current time to the tick atom so surfaces that read it redraw. Nothing here
 * draws.
 */
import type { EngineInterface } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';
import { guarded } from '../adapter/guard';
import { repeatWrite, timerSlot } from './repeat_write';

export const TICK_MS = 1000;

export type TickHandler = () => Promise<void>;

export type TickerDeps = Pick<Deps, 'state' | 'clock'>;

const ticks = timerSlot();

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
    const { state, clock } = deps;
    repeatWrite($, ticks, {
        clock,
        ms: TICK_MS,
        label: 'tickWrite',
        write: async () => {
            const at = await clock.now();
            await state.tick.update(() => ({ at }));
        },
        after: async () => runHandler($, onTick),
    });
}

export function startTicker(
    $: EngineInterface,
    onTick: TickHandler | null,
): void {
    startTickerWith(createDeps($), $, onTick);
}
