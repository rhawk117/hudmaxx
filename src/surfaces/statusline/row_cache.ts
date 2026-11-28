/**
 * Status line cache row: state with time left, lifetime and hit rate; tokens
 * read and written; what a cold cache would re-cache; and from 144 columns the
 * misses with the latest cause and the rebuilds. Pure: everything arrives in
 * the view, and a fact that is missing is left out.
 */
import { MARKS } from '../../palette/glyphs';
import { formatPercent, formatTokens } from '../../render/format';
import type { Cell } from '../../render/layout';
import { summarizeCache } from '../../signals/cache';
import type { CacheView } from '../../signals/cache';

import { dotted, span } from './grid';
import type { Group } from './grid';
import type { StatusView } from './index';

const HIT_GOOD = 80;
const HIT_FAIR = 50;
const WARM_SHARE = 0.2;
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const CLOCK_DIGITS = 2;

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

function stateFact(cache: CacheView): Cell[] | null {
    if (cache.msLeft === null || cache.ttlMs === null) {
        return null;
    }
    if (cache.msLeft === 0) {
        return [span(`${MARKS.cache} cold`, 'bad')];
    }
    const role = cache.msLeft < cache.ttlMs * WARM_SHARE ? 'warn' : 'ok';
    return [span(`${MARKS.cache} warm ${formatCountdown(cache.msLeft)}`, role)];
}

function lifetimeFact(cache: CacheView): Cell[] | null {
    if (cache.ttlMs === null) {
        return null;
    }
    return [span('ttl ', 'dim'), span(formatLifetime(cache.ttlMs), 'text')];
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

function hitFact(cache: CacheView): Cell[] | null {
    if (cache.hitPercent === null) {
        return null;
    }
    return [
        span('hit ', 'dim'),
        span(formatPercent(cache.hitPercent), hitRole(cache.hitPercent)),
    ];
}

function stateGroup(cache: CacheView): Group {
    const facts = [stateFact(cache), lifetimeFact(cache), hitFact(cache)];
    return dotted(facts.filter((fact) => fact !== null));
}

function tokenFact(word: string, tokens: number): Cell[] | null {
    if (tokens <= 0) {
        return null;
    }
    return [span(`${word} `, 'dim'), span(formatTokens(tokens), 'text')];
}

function flowGroup(view: StatusView, cache: CacheView): Group {
    const facts = [
        tokenFact('read', view.step.totals.cacheRead),
        tokenFact('wrote', cache.tokensWritten),
    ];
    return dotted(facts.filter((fact) => fact !== null));
}

function recacheGroup(cache: CacheView): Group {
    if (cache.recacheTokens <= 0) {
        return [];
    }
    return [
        span('if cold re-caches ', 'dim'),
        span(formatTokens(cache.recacheTokens), 'warn'),
    ];
}

function missGroup(cache: CacheView): Group {
    const latest = cache.misses.at(-1);
    if (latest === undefined) {
        return [];
    }
    return dotted([
        [
            span('misses ', 'dim'),
            span(String(cache.misses.length), 'warn'),
            span(` (${latest.cause})`, 'dim'),
        ],
        [span('rebuilds ', 'dim'), span(String(cache.rebuilds), 'text')],
    ]);
}

export function buildCacheRow(view: StatusView): Group[] {
    const cache = summarizeCache(view.step.requests, view.now);
    const groups = [
        stateGroup(cache),
        flowGroup(view, cache),
        recacheGroup(cache),
        missGroup(cache),
    ];
    if (groups.every((group) => group.length === 0)) {
        return [[span('n/a', 'dim')]];
    }
    return groups;
}
