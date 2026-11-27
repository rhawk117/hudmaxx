/**
 * Prompt cache health: lifetime from the write split, time left before it
 * goes cold, hit rate, and the misses with their cause. Only the primary
 * agent's requests count, because a subagent has its own cache.
 */
import type { RequestSample } from '../adapter/state';

export type MissCause = 'expired' | 'model-change' | 'invalidated';

export interface CacheMiss {
    at: number;
    cause: MissCause;
    tokensRewritten: number;
}

export interface CacheView {
    ttlMs: number | null;
    msLeft: number | null;
    hitPercent: number | null;
    misses: CacheMiss[];
    rebuilds: number;
    tokensWritten: number;
    recacheTokens: number;
}

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const FIVE = 5;
const PERCENT = 100;

export const FIVE_MINUTES_MS = FIVE * MS_PER_MINUTE;
export const ONE_HOUR_MS = MINUTES_PER_HOUR * MS_PER_MINUTE;

function written(request: RequestSample): number {
    return request.cacheWrite5m + request.cacheWrite1h;
}

function findLifetime(requests: readonly RequestSample[]): number | null {
    for (const request of requests.toReversed()) {
        if (request.cacheWrite1h > 0) {
            return ONE_HOUR_MS;
        }
        if (request.cacheWrite5m > 0) {
            return FIVE_MINUTES_MS;
        }
    }
    return null;
}

function findHitPercent(requests: readonly RequestSample[]): number | null {
    let read = 0;
    let total = 0;
    for (const request of requests) {
        read += request.cacheRead;
        total += request.cacheRead + request.input + written(request);
    }
    if (total === 0) {
        return null;
    }
    return (read / total) * PERCENT;
}

function findCause(
    request: RequestSample,
    previous: RequestSample,
    ttlMs: number,
): MissCause {
    if (request.at - previous.at > ttlMs) {
        return 'expired';
    }
    if (request.model !== previous.model) {
        return 'model-change';
    }
    return 'invalidated';
}

function findMisses(
    requests: readonly RequestSample[],
    ttlMs: number,
): CacheMiss[] {
    const misses: CacheMiss[] = [];
    let previous: RequestSample | null = null;
    let hasCached = false;
    for (const request of requests) {
        if (previous !== null && hasCached && request.cacheRead === 0) {
            misses.push({
                at: request.at,
                cause: findCause(request, previous, ttlMs),
                tokensRewritten: written(request),
            });
        }
        hasCached = hasCached || request.cacheRead + written(request) > 0;
        previous = request;
    }
    return misses;
}

export function summarizeCache(
    requests: readonly RequestSample[],
    now: number,
): CacheView {
    const own = requests.filter((request) => request.agentId === null);
    const last = own.at(-1) ?? null;
    const ttlMs = findLifetime(own);
    const misses = findMisses(own, ttlMs ?? FIVE_MINUTES_MS);
    let msLeft: number | null = null;
    if (ttlMs !== null && last !== null) {
        msLeft = Math.max(0, last.at + ttlMs - now);
    }
    return {
        ttlMs,
        msLeft,
        hitPercent: findHitPercent(own),
        misses,
        rebuilds: misses.filter((miss) => miss.tokensRewritten > 0).length,
        tokensWritten: own.reduce((sum, request) => sum + written(request), 0),
        recacheTokens: last === null ? 0 : last.cacheRead + written(last),
    };
}
