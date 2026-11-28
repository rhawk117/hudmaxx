/**
 * Animate: one frame timer that runs only while a turn runs. It writes an
 * incrementing counter to the frame atom five times a second so surfaces that
 * read it redraw. Nothing here draws.
 */
import type { EngineInterface } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';
import { guarded } from '../adapter/guard';

export const FRAME_MS = 200;

export type AnimateDeps = Pick<Deps, 'state' | 'clock'>;

// NOTE:: at most one frame timer exists, so a second start replaces the first.
let cancelTimer: (() => void) | null = null;

export function stopFrames(): void {
    cancelTimer?.();
    cancelTimer = null;
}

export function startFramesWith(deps: AnimateDeps, $: EngineInterface): void {
    stopFrames();
    const { state, clock } = deps;
    // oxlint-disable-next-line unicorn/no-array-callback-reference -- Clock.every is a timer, not an array method
    const cancel = clock.every(FRAME_MS, () => {
        void (async () => {
            const wrote = await guarded($, 'frameWrite', async () => {
                await state.frame.update((frame) => ({ n: frame.n + 1 }));
                return true;
            });
            if (wrote === null) {
                cancel();
            }
        })();
    });
    cancelTimer = cancel;
}

export function startFrames($: EngineInterface): void {
    startFramesWith(createDeps($), $);
}
