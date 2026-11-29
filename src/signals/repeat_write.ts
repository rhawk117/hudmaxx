/**
 * Repeat write: one timer that writes to an atom on every beat, cancels
 * itself when a write fails, and runs an optional step after each good
 * write. A slot holds at most one timer, so a second start replaces the
 * first. The frame timer and the ticker are both built on it.
 */
import type { EngineInterface } from 'claude-code';

import type { Clock } from '../adapter/clock';
import { guarded } from '../adapter/guard';

export interface RepeatSpec {
    clock: Clock;
    ms: number;
    /** The name a failed write is logged under. */
    label: string;
    write: () => Promise<void>;
    after?: () => Promise<void>;
}

/** Where one repeating timer keeps its cancel. */
export interface TimerSlot {
    cancel: (() => void) | null;
}

export function timerSlot(): TimerSlot {
    return { cancel: null };
}

export function stopRepeat(slot: TimerSlot): void {
    slot.cancel?.();
    slot.cancel = null;
}

export function repeatWrite(
    $: Pick<EngineInterface, 'ui'>,
    slot: TimerSlot,
    spec: RepeatSpec,
): void {
    stopRepeat(slot);
    // oxlint-disable-next-line unicorn/no-array-callback-reference -- Clock.every is a timer, not an array method
    const cancel = spec.clock.every(spec.ms, () => {
        void (async () => {
            const wrote = await guarded($, spec.label, async () => {
                await spec.write();
                return true;
            });
            if (wrote === null) {
                cancel();
                return;
            }
            await spec.after?.();
        })();
    });
    slot.cancel = cancel;
}
