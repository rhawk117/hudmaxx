/**
 * Context trend: tokens added per turn and turns left before compaction.
 */
import { describe, expect, test } from 'claude-code/testing';

import { contextTrend } from '../src/signals/context';

describe('contextTrend', () => {
    test('averages the rises and counts the turns left', () => {
        const trend = contextTrend([1000, 2000, 4000], 10_000, 90);
        expect(trend).toEqual({ addedPerTurn: 1500, turnsLeft: 3 });
    });

    test('skips a fall as a compaction', () => {
        const trend = contextTrend([1000, 3000, 500, 1500], 10_000, 90);
        expect(trend.addedPerTurn).toBe(1500);
    });

    test('never reports fewer than zero turns left', () => {
        const trend = contextTrend([8000, 9500], 10_000, 90);
        expect(trend.turnsLeft).toBe(0);
    });

    test('has no turns left when auto-compaction is off', () => {
        const trend = contextTrend([1000, 2000], 10_000, null);
        expect(trend).toEqual({ addedPerTurn: 1000, turnsLeft: null });
    });

    test('is null with fewer than two samples', () => {
        const none = { addedPerTurn: null, turnsLeft: null };
        expect(contextTrend([], 10_000, 90)).toEqual(none);
        expect(contextTrend([1000], 10_000, 90)).toEqual(none);
    });

    test('is null without a rise, and turnsLeft is null without a window', () => {
        const none = { addedPerTurn: null, turnsLeft: null };
        expect(contextTrend([2000, 1000], 10_000, 90)).toEqual(none);
        const noWindow = contextTrend([1000, 2000], null, 90);
        expect(noWindow).toEqual({ addedPerTurn: 1000, turnsLeft: null });
    });
});
