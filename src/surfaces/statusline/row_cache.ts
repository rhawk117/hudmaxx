/**
 * Status line row 5: the prompt cache state and time left, lifetime, hit rate,
 * misses with the latest cause, rebuilds, tokens written and what a cold cache
 * would re-cache. Pure: everything arrives in the view, and a fact that is
 * missing drops its cell.
 */
import { MARKS } from '../../palette/glyphs';
import { formatPercent, formatTokens } from '../../render/format';
import { labelledRow } from '../../render/groups';
import type { Group } from '../../render/groups';
import type { Cell } from '../../render/layout';
import { summarizeCache } from '../../signals/cache';
import type { CacheView } from '../../signals/cache';

import type { StatusView } from './index';

const LABEL = 'cache';
const STATE_MARK = MARKS.cache;
const HIT_GOOD = 80;
const HIT_FAIR = 50;
const WARM_SHARE = 0.2;
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const CLOCK_DIGITS = 2;
const GROUP_PRIORITY = 1;

const PRIORITY = {
    state: 7,
    hit: 6,
    misses: 5,
    recache: 4,
    lifetime: 3,
    rebuilds: 2,
    written: 1,
} as const;

function pad2(value: number): string {
    return String(value).padStart(CLOCK_DIGITS, '0');
}

function formatCountdown(ms: number): string {
    const totalSeconds = Math.floor(ms / MS_PER_SECOND);
    const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
    return `${pad2(minutes)}:${pad2(totalSeconds % SECONDS_PER_MINUTE)}`;
}

function formatLifetime(ms: number): string {
    const minutes = Math.round(ms / MS_PER_SECOND / SECONDS_PER_MINUTE);
    if (minutes >= MINUTES_PER_HOUR && minutes % MINUTES_PER_HOUR === 0) {
        return `${String(minutes / MINUTES_PER_HOUR)}h`;
    }
    return `${String(minutes)}m`;
}

function stateCell(cache: CacheView): Cell | null {
    if (cache.msLeft === null || cache.ttlMs === null) {
        return null;
    }
    if (cache.msLeft === 0) {
        return {
            text: `${STATE_MARK} cold`,
            priority: PRIORITY.state,
            role: 'bad',
        };
    }
    const isLow = cache.msLeft < cache.ttlMs * WARM_SHARE;
    return {
        text: `${STATE_MARK} warm ${formatCountdown(cache.msLeft)}`,
        priority: PRIORITY.state,
        role: isLow ? 'warn' : 'ok',
    };
}

function lifetimeCell(cache: CacheView): Cell | null {
    if (cache.ttlMs === null) {
        return null;
    }
    return {
        text: `ttl ${formatLifetime(cache.ttlMs)}`,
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
        text: `misses ${String(cache.misses.length)} (${latest.cause})`,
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

function recacheCell(cache: CacheView): Cell | null {
    if (cache.recacheTokens <= 0) {
        return null;
    }
    return {
        text: `if cold re-caches ${formatTokens(cache.recacheTokens)}`,
        priority: PRIORITY.recache,
        role: 'info',
    };
}

export function buildCacheRow(view: StatusView, columns: number): Cell[] {
    const cache = summarizeCache(view.step.requests, view.now);
    const cells = [
        stateCell(cache),
        lifetimeCell(cache),
        hitCell(cache),
        missCell(cache),
        rebuildCell(cache),
        writtenCell(cache),
        recacheCell(cache),
    ].filter((cell): cell is Cell => cell !== null);
    if (cells.length === 0) {
        cells.push({ text: 'n/a', priority: 1, role: 'dim' });
    }
    const groups: Group[] = [{ cells, priority: GROUP_PRIORITY }];
    return labelledRow(LABEL, groups, columns);
}
