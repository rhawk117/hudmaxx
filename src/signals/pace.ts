/**
 * Usage pace: percent of a rate-limit window used divided by the percent of
 * that window already elapsed, plus the time left until the reset.
 */
import type { RateLimit } from '../adapter/state';

export interface Pace {
    ratio: number;
    percentUsed: number;
    percentElapsed: number;
    msToReset: number;
}

const MS_PER_HOUR = 3_600_000;
const HOURS_PER_FIVE_HOUR_WINDOW = 5;
const HOURS_PER_SEVEN_DAY_WINDOW = 168;

export const FIVE_HOUR_MS = HOURS_PER_FIVE_HOUR_WINDOW * MS_PER_HOUR;
export const SEVEN_DAY_MS = HOURS_PER_SEVEN_DAY_WINDOW * MS_PER_HOUR;

const PERCENT = 100;

export function computePace(
    limit: RateLimit | null,
    windowMs: number,
    now: number,
): Pace | null {
    const resetsAt = limit?.resetsAt ?? null;
    if (limit === null || resetsAt === null || windowMs <= 0) {
        return null;
    }
    const msToReset = Math.max(0, resetsAt - now);
    const elapsed = Math.min(windowMs, windowMs - msToReset);
    if (elapsed <= 0) {
        return null;
    }
    const percentElapsed = (elapsed / windowMs) * PERCENT;
    return {
        ratio: limit.percentUsed / percentElapsed,
        percentUsed: limit.percentUsed,
        percentElapsed,
        msToReset,
    };
}
