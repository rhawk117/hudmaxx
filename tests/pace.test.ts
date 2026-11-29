/**
 * Usage pace: ratio of percent used to percent of the window elapsed.
 */
import { describe, expect, test } from 'claude-code/testing';

import { computePace, FIVE_HOUR_MS } from '../src/signals/pace';

const NOW = 1_000_000_000;

describe('computePace', () => {
    test('divides percent used by percent elapsed and reports time to reset', () => {
        const limit = {
            kind: 'five_hour',
            percentUsed: 50,
            resetsAt: NOW + FIVE_HOUR_MS / 2,
        };
        const pace = computePace(limit, FIVE_HOUR_MS, NOW);
        expect(pace).toEqual({
            ratio: 1,
            percentUsed: 50,
            percentElapsed: 50,
            msToReset: FIVE_HOUR_MS / 2,
        });
    });

    test('returns null for a missing limit or reset time', () => {
        expect(computePace(null, FIVE_HOUR_MS, NOW)).toBeNull();
        const noReset = { kind: 'five_hour', percentUsed: 10, resetsAt: null };
        expect(computePace(noReset, FIVE_HOUR_MS, NOW)).toBeNull();
    });

    test('returns null when no time has elapsed', () => {
        const limit = {
            kind: 'five_hour',
            percentUsed: 0,
            resetsAt: NOW + FIVE_HOUR_MS,
        };
        expect(computePace(limit, FIVE_HOUR_MS, NOW)).toBeNull();
    });
});
