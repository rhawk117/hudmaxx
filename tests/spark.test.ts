/**
 * Sparkline scaling, padding, truncation and flat-input behavior.
 */
import { describe, expect, test } from 'claude-code/testing';

import { sparkline } from '../src/render/spark';

describe('sparkline', () => {
    test('scales samples across the eight block glyphs', () => {
        expect(sparkline([0, 1, 2, 3, 4, 5, 6, 7], 8)).toBe('▁▂▃▄▅▆▇█');
    });

    test('pads on the left with the lowest block when samples are short', () => {
        expect(sparkline([0, 7], 5)).toBe('▁▁▁▁█');
    });

    test('keeps the most recent samples when there are more than width', () => {
        expect(sparkline([7, 7, 0, 7], 2)).toBe('▁█');
    });

    test('draws a flat line for empty and flat input', () => {
        expect(sparkline([], 4)).toBe('▁▁▁▁');
        expect(sparkline([5, 5, 5], 3)).toBe('▁▁▁');
    });

    test('returns an empty string for a non-positive width', () => {
        expect(sparkline([1, 2], 0)).toBe('');
        expect(sparkline([1, 2], -3)).toBe('');
    });

    test('returns an empty string for NaN and Infinity widths without throwing', () => {
        expect(sparkline([1, 2], Number.NaN)).toBe('');
        expect(sparkline([1, 2], Number.POSITIVE_INFINITY)).toBe('');
        expect(sparkline([1, 2], Number.NEGATIVE_INFINITY)).toBe('');
    });

    test('floors a fractional width', () => {
        expect(sparkline([0, 7, 3], 2.7)).toBe('█▁');
        expect(sparkline([1, 2], 0.5)).toBe('');
    });
});
