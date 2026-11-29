/**
 * Cache summary: lifetime, time left, hit rate, misses and rebuilds.
 */
import { describe, expect, test } from 'claude-code/testing';

import type { RequestSample } from '../src/adapter/state';
import {
    FIVE_MINUTES_MS,
    ONE_HOUR_MS,
    summarizeCache,
} from '../src/signals/cache';

const START = 1_000_000;
const MINUTE = 60_000;

function sample(overrides: Partial<RequestSample>): RequestSample {
    return {
        at: START,
        model: 'opus',
        apiMs: 100,
        agentId: null,
        input: 0,
        cacheRead: 0,
        cacheWrite5m: 0,
        cacheWrite1h: 0,
        output: 10,
        ...overrides,
    };
}

describe('summarizeCache', () => {
    test('reports an empty view when nothing was requested', () => {
        expect(summarizeCache([], START)).toEqual({
            ttlMs: null,
            msLeft: null,
            hitPercent: null,
            misses: [],
            rebuilds: 0,
            tokensWritten: 0,
            recacheTokens: 0,
        });
    });

    test('derives a five-minute lifetime and counts down from the last request', () => {
        const requests = [sample({ cacheWrite5m: 1000 })];
        const view = summarizeCache(requests, START + MINUTE);
        expect(view.ttlMs).toBe(FIVE_MINUTES_MS);
        expect(view.msLeft).toBe(FIVE_MINUTES_MS - MINUTE);
        expect(summarizeCache(requests, START + ONE_HOUR_MS).msLeft).toBe(0);
    });

    test('derives a one-hour lifetime from one-hour writes', () => {
        const requests = [sample({ cacheWrite1h: 500 })];
        expect(summarizeCache(requests, START).ttlMs).toBe(ONE_HOUR_MS);
    });

    test('computes the hit percent across requests', () => {
        const requests = [
            sample({ cacheWrite5m: 100 }),
            sample({ at: START + MINUTE, cacheRead: 100, input: 0 }),
        ];
        expect(summarizeCache(requests, START).hitPercent).toBe(50);
    });

    test('reports a miss after a write, caused by expiry', () => {
        const requests = [
            sample({ cacheWrite5m: 100 }),
            sample({ at: START + 10 * MINUTE, cacheWrite5m: 120 }),
        ];
        const view = summarizeCache(requests, START + 10 * MINUTE);
        expect(view.misses).toEqual([
            { at: START + 10 * MINUTE, cause: 'expired', tokensRewritten: 120 },
        ]);
        expect(view.rebuilds).toBe(1);
        expect(view.tokensWritten).toBe(220);
        expect(view.recacheTokens).toBe(120);
    });

    test('names a model change and an invalidation', () => {
        const requests = [
            sample({ cacheWrite5m: 100 }),
            sample({ at: START + MINUTE, model: 'haiku', input: 5 }),
            sample({ at: START + 2 * MINUTE, model: 'haiku', input: 5 }),
        ];
        const view = summarizeCache(requests, START + 2 * MINUTE);
        expect(view.misses.map((miss) => miss.cause)).toEqual([
            'model-change',
            'invalidated',
        ]);
        expect(view.rebuilds).toBe(0);
    });

    test('ignores subagent requests', () => {
        const requests = [
            sample({ cacheWrite5m: 100 }),
            sample({ at: START + MINUTE, agentId: 'a1', input: 5 }),
        ];
        expect(summarizeCache(requests, START).misses).toEqual([]);
    });
});
