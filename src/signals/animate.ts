/**
 * Animate: one frame timer that runs only while a turn runs. It writes an
 * incrementing counter to the frame atom five times a second so surfaces that
 * read it redraw. Nothing here draws.
 */
import type { EngineInterface } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';
import { repeatWrite, stopRepeat, timerSlot } from './repeat_write';

export const FRAME_MS = 200;

export type AnimateDeps = Pick<Deps, 'state' | 'clock'>;

const frames = timerSlot();

export function stopFrames(): void {
    stopRepeat(frames);
}

export function startFramesWith(deps: AnimateDeps, $: EngineInterface): void {
    const { state, clock } = deps;
    repeatWrite($, frames, {
        clock,
        ms: FRAME_MS,
        label: 'frameWrite',
        write: async () => {
            await state.frame.update((frame) => ({ n: frame.n + 1 }));
        },
    });
}

export function startFrames($: EngineInterface): void {
    startFramesWith(createDeps($), $);
}
