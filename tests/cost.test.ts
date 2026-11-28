/**
 * Tests for the price table: hand-computed figures and unknown models.
 */
import { describe, expect, test } from 'claude-code/testing';
import { apiCost, priceFor, recacheCost } from '../src/signals/cost';

const NORMAL = { isFastMode: false };
const FAST = { isFastMode: true };

const USAGE = {
    input: 1_000_000,
    cacheRead: 2_000_000,
    cacheWrite5m: 1_000_000,
    cacheWrite1h: 1_000_000,
    output: 1_000_000,
};

describe('priceFor', () => {
    test('derives cache prices from input', () => {
        expect(priceFor('claude-opus-4-7', NORMAL)).toEqual({
            input: 5,
            output: 25,
            cacheRead: 0.5,
            cacheWrite5m: 6.25,
            cacheWrite1h: 10,
        });
    });

    test('uses the cheaper cache read on fable 5.2', () => {
        expect(priceFor('claude-fable-5-2', NORMAL)?.cacheRead).toBe(0.2);
        expect(priceFor('claude-opus-5-5', NORMAL)?.cacheRead).toBe(0.2);
    });

    test('doubles every price in fast mode', () => {
        expect(priceFor('claude-opus-4-7', FAST)).toEqual({
            input: 10,
            output: 50,
            cacheRead: 1,
            cacheWrite5m: 12.5,
            cacheWrite1h: 20,
        });
    });

    test('matches the longest id after stripping decorations', () => {
        expect(priceFor('claude-fable-5-2[1m]', NORMAL)?.input).toBe(8);
        expect(priceFor('claude-fable-5[1m]', NORMAL)?.input).toBe(10);
        expect(priceFor('claude-sonnet-5-20261001', NORMAL)?.input).toBe(2);
        expect(priceFor('claude-haiku-5-5-20260301', NORMAL)?.input).toBe(0.1);
    });

    test('returns null for unknown or missing models', () => {
        expect(priceFor('gpt-4', NORMAL)).toBeNull();
        expect(priceFor('claude-sonnet-5-6', NORMAL)).toBeNull();
        expect(apiCost(USAGE, 'claude-sonnet-5-6', NORMAL)).toBeNull();
        expect(priceFor(null, NORMAL)).toBeNull();
    });
});

describe('inherited object members', () => {
    test('are not model ids', () => {
        expect(priceFor('constructor', NORMAL)).toBeNull();
        expect(priceFor('toString', NORMAL)).toBeNull();
        expect(apiCost(USAGE, 'constructor', NORMAL)).toBeNull();
        expect(apiCost(USAGE, 'toString', NORMAL)).toBeNull();
        expect(
            recacheCost(1000, '__proto__', { ttlMs: null, isFastMode: false }),
        ).toBeNull();
    });
});

describe('apiCost', () => {
    test('sums every token class', () => {
        // 5 + 2 * 0.5 + 6.25 + 10 + 25 dollars
        expect(apiCost(USAGE, 'claude-opus-4-7', NORMAL)).toBe(47.25);
    });

    test('is null for an unknown model', () => {
        expect(apiCost(USAGE, 'mystery', NORMAL)).toBeNull();
    });
});

describe('recacheCost', () => {
    test('uses the five-minute price below an hour', () => {
        expect(
            recacheCost(1_000_000, 'claude-opus-4-7', {
                ttlMs: 300_000,
                isFastMode: false,
            }),
        ).toBe(6.25);
        expect(
            recacheCost(1_000_000, 'claude-opus-4-7', {
                ttlMs: null,
                isFastMode: false,
            }),
        ).toBe(6.25);
    });

    test('uses the one-hour price at an hour or more', () => {
        expect(
            recacheCost(500_000, 'claude-opus-4-7', {
                ttlMs: 3_600_000,
                isFastMode: false,
            }),
        ).toBe(5);
    });

    test('doubles the figure in fast mode', () => {
        expect(
            recacheCost(1_000_000, 'claude-opus-4-7', {
                ttlMs: 300_000,
                isFastMode: true,
            }),
        ).toBe(12.5);
    });

    test('is null for an unknown model', () => {
        expect(
            recacheCost(1000, null, { ttlMs: null, isFastMode: false }),
        ).toBeNull();
    });
});
