/**
 * Status line row 5: prompt cache time left, lifetime, hit rate, misses with
 * the latest cause, rebuilds, tokens written and what a cold cache would cost
 * to rebuild. Pure: everything arrives in the view, and a fact that is
 * missing drops its cell.
 */
import {
    formatDuration,
    formatMoney,
    formatPercent,
    formatTokens,
} from '../../render/format';
import { fitSegments } from '../../render/layout';
import type { Cell } from '../../render/layout';
import { summarizeCache } from '../../signals/cache';
import type { CacheView } from '../../signals/cache';
import { recacheCost } from '../../signals/cost';

import type { StatusView } from './index';

const SEPARATOR = '  ';
const HIT_GOOD = 80;
const HIT_FAIR = 50;
const WARM_SHARE = 0.2;

const PRIORITY = {
    left: 7,
    hit: 6,
    misses: 5,
    recache: 4,
    lifetime: 3,
    rebuilds: 2,
    written: 1,
} as const;

function leftCell(cache: CacheView): Cell | null {
    if (cache.msLeft === null || cache.ttlMs === null) {
        return null;
    }
    if (cache.msLeft === 0) {
        return { text: 'cache cold', priority: PRIORITY.left, role: 'bad' };
    }
    const isLow = cache.msLeft < cache.ttlMs * WARM_SHARE;
    return {
        text: `cache ${formatDuration(cache.msLeft)} left`,
        priority: PRIORITY.left,
        role: isLow ? 'warn' : 'ok',
    };
}

function lifetimeCell(cache: CacheView): Cell | null {
    if (cache.ttlMs === null) {
        return null;
    }
    return {
        text: `ttl ${formatDuration(cache.ttlMs)}`,
        priority: PRIORITY.lifetime,
        role: 'dim',
    };
}

function hitRole(percent: number): Cell['role'] {
    if (percent >= HIT_GOOD) {
        return 'ok';
    }
    if (percent >= HIT_FAIR) {
        return 'note';
    }
    return 'warn';
}

function hitCell(cache: CacheView): Cell | null {
    if (cache.hitPercent === null) {
        return null;
    }
    return {
        text: `hit ${formatPercent(cache.hitPercent)}`,
        priority: PRIORITY.hit,
        role: hitRole(cache.hitPercent),
    };
}

function missCell(cache: CacheView): Cell | null {
    const latest = cache.misses.at(-1);
    if (latest === undefined) {
        return null;
    }
    return {
        text: `miss ${String(cache.misses.length)} (${latest.cause})`,
        priority: PRIORITY.misses,
        role: 'warn',
    };
}

function rebuildCell(cache: CacheView): Cell | null {
    if (cache.misses.length === 0) {
        return null;
    }
    return {
        text: `rebuilds ${String(cache.rebuilds)}`,
        priority: PRIORITY.rebuilds,
        role: 'text',
    };
}

function writtenCell(cache: CacheView): Cell | null {
    if (cache.tokensWritten <= 0) {
        return null;
    }
    return {
        text: `written ${formatTokens(cache.tokensWritten)}`,
        priority: PRIORITY.written,
        role: 'text',
    };
}

function recacheCell(view: StatusView, cache: CacheView): Cell | null {
    const model = view.session.model ?? view.step.model;
    if (cache.recacheTokens <= 0 || cache.ttlMs === null) {
        return null;
    }
    const cost = recacheCost(cache.recacheTokens, model, {
        ttlMs: cache.ttlMs,
        isFastMode: view.session.isFastMode === true,
    });
    if (cost === null) {
        return null;
    }
    return {
        text: `API-eq ${formatMoney(cost)} if cold`,
        priority: PRIORITY.recache,
        role: 'info',
    };
}

export function buildCacheRow(view: StatusView, columns: number): Cell[] {
    const cache = summarizeCache(view.step.requests, view.now);
    const cells = [
        leftCell(cache),
        lifetimeCell(cache),
        hitCell(cache),
        missCell(cache),
        rebuildCell(cache),
        writtenCell(cache),
        recacheCell(view, cache),
    ].filter((cell): cell is Cell => cell !== null);
    if (cells.length === 0) {
        cells.push({ text: 'cache n/a', priority: 1, role: 'dim' });
    }
    return fitSegments(cells, columns, SEPARATOR);
}
