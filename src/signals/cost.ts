/**
 * API-equivalent cost and re-cache cost from one price table. Pure module:
 * token counts and a model id in, US dollars out, null for an unknown model.
 */
import type { Usage } from '../adapter/state';

export interface ModelPrice {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite5m: number;
    cacheWrite1h: number;
}

// NOTE:: public API list prices as of PRICES_AS_OF; haiku 5.5 uses its base tier; the result is an API-equivalent estimate, not a bill.
export const PRICES_AS_OF = '2026-11-03';

const TOKENS_PER_MILLION = 1_000_000;
const MS_PER_HOUR = 3_600_000;
const CACHE_WRITE_5M_MULTIPLIER = 1.25;
const CACHE_WRITE_1H_MULTIPLIER = 2;
const FAST_MODE_MULTIPLIER = 2;
const CACHE_READ_MULTIPLIER_DEEP = 0.025;
const CACHE_READ_MULTIPLIER_MID = 0.05;
const CACHE_READ_MULTIPLIER_BASE = 0.1;

interface BasePrice {
    input: number;
    output: number;
    cacheReadMultiplier: number;
}

const BASE_PRICES: Record<string, BasePrice> = {
    'claude-fable-5-2': {
        input: 8,
        output: 40,
        cacheReadMultiplier: CACHE_READ_MULTIPLIER_DEEP,
    },
    'claude-mythos-5-2': {
        input: 8,
        output: 40,
        cacheReadMultiplier: CACHE_READ_MULTIPLIER_DEEP,
    },
    'claude-fable-5-1': {
        input: 10,
        output: 50,
        cacheReadMultiplier: CACHE_READ_MULTIPLIER_DEEP,
    },
    'claude-mythos-5-1': {
        input: 10,
        output: 50,
        cacheReadMultiplier: CACHE_READ_MULTIPLIER_DEEP,
    },
    'claude-fable-5': {
        input: 10,
        output: 50,
        cacheReadMultiplier: CACHE_READ_MULTIPLIER_BASE,
    },
    'claude-opus-5-5': {
        input: 4,
        output: 20,
        cacheReadMultiplier: CACHE_READ_MULTIPLIER_MID,
    },
    'claude-opus-5': {
        input: 5,
        output: 25,
        cacheReadMultiplier: CACHE_READ_MULTIPLIER_BASE,
    },
    'claude-opus-4-8': {
        input: 5,
        output: 25,
        cacheReadMultiplier: CACHE_READ_MULTIPLIER_BASE,
    },
    'claude-opus-4-7': {
        input: 5,
        output: 25,
        cacheReadMultiplier: CACHE_READ_MULTIPLIER_BASE,
    },
    'claude-opus-4-6': {
        input: 5,
        output: 25,
        cacheReadMultiplier: CACHE_READ_MULTIPLIER_BASE,
    },
    'claude-sonnet-5-5': {
        input: 2,
        output: 10,
        cacheReadMultiplier: CACHE_READ_MULTIPLIER_MID,
    },
    'claude-sonnet-5': {
        input: 2,
        output: 10,
        cacheReadMultiplier: CACHE_READ_MULTIPLIER_BASE,
    },
    'claude-sonnet-4-6': {
        input: 3,
        output: 15,
        cacheReadMultiplier: CACHE_READ_MULTIPLIER_BASE,
    },
    'claude-haiku-5-5': {
        input: 0.1,
        output: 0.5,
        cacheReadMultiplier: CACHE_READ_MULTIPLIER_BASE,
    },
    'claude-haiku-4-5': {
        input: 1,
        output: 5,
        cacheReadMultiplier: CACHE_READ_MULTIPLIER_BASE,
    },
};

const IDS_LONGEST_FIRST = Object.keys(BASE_PRICES).toSorted(
    (a, b) => b.length - a.length,
);

function matchRow(model: string): BasePrice | null {
    const bracket = model.indexOf('[');
    const stripped = bracket === -1 ? model : model.slice(0, bracket);
    const id = IDS_LONGEST_FIRST.find((candidate) =>
        stripped.startsWith(candidate),
    );
    if (id === undefined) {
        return null;
    }
    return BASE_PRICES[id] ?? null;
}

export function priceFor(
    model: string | null,
    // eslint-disable-next-line no-restricted-syntax -- FBT001: signature fixed by the cost interface
    isFastMode: boolean,
): ModelPrice | null {
    if (model === null) {
        return null;
    }
    const row = matchRow(model);
    if (row === null) {
        return null;
    }
    const speed = isFastMode ? FAST_MODE_MULTIPLIER : 1;
    return {
        input: row.input * speed,
        output: row.output * speed,
        cacheRead: row.input * row.cacheReadMultiplier * speed,
        cacheWrite5m: row.input * CACHE_WRITE_5M_MULTIPLIER * speed,
        cacheWrite1h: row.input * CACHE_WRITE_1H_MULTIPLIER * speed,
    };
}

export function apiCost(
    usage: Usage,
    model: string | null,
    // eslint-disable-next-line no-restricted-syntax -- FBT001: signature fixed by the cost interface
    isFastMode: boolean,
): number | null {
    const price = priceFor(model, isFastMode);
    if (price === null) {
        return null;
    }
    const dollars =
        usage.input * price.input +
        usage.output * price.output +
        usage.cacheRead * price.cacheRead +
        usage.cacheWrite5m * price.cacheWrite5m +
        usage.cacheWrite1h * price.cacheWrite1h;
    return dollars / TOKENS_PER_MILLION;
}

export function recacheCost(
    tokens: number,
    model: string | null,
    ttlMs: number | null,
): number | null {
    const price = priceFor(model, false);
    if (price === null) {
        return null;
    }
    const isHour = ttlMs !== null && ttlMs >= MS_PER_HOUR;
    const perMillion = isHour ? price.cacheWrite1h : price.cacheWrite5m;
    return (tokens * perMillion) / TOKENS_PER_MILLION;
}
