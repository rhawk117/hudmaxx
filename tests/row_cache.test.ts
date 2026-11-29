/**
 * Cache row: a hand-built view, groups read as text and checked by colour,
 * and as the clock moves.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { StatusView } from '../src/surfaces/statusline/view';
import type { Group } from '../src/surfaces/statusline/grid';
import { buildCacheRow } from '../src/surfaces/statusline/row_cache';

const MINUTE_MS = 60_000;
const NOW = 1_800_000_000_000;

const BASE = {
    input: 100,
    cacheRead: 0,
    cacheWrite5m: 0,
    cacheWrite1h: 0,
    output: 50,
    model: 'claude-sonnet-4-6',
    apiMs: 100,
    agentId: null,
};

const REQUESTS = [
    { ...BASE, at: NOW - 20 * MINUTE_MS, cacheWrite5m: 40_000 },
    { ...BASE, at: NOW - 10 * MINUTE_MS, cacheWrite5m: 45_000 },
    { ...BASE, at: NOW - 2 * MINUTE_MS, cacheRead: 45_000 },
];

function makeView(now: number): StatusView {
    return {
        session: { ...defaults.session, model: 'claude-sonnet-4-6' },
        turn: defaults.turn,
        step: {
            ...defaults.step,
            requests: REQUESTS,
            totals: { ...defaults.step.totals, cacheRead: 152_000 },
        },
        measure: defaults.measure,
        git: defaults.git,
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: 'unicode',
        now,
    };
}

function groupText(group: Group | undefined): string {
    return (group ?? []).map((cell) => cell.text).join('');
}

function roleOf(group: Group | undefined, text: string): string | undefined {
    return group?.find((cell) => cell.text.includes(text))?.role;
}

describe('buildCacheRow', () => {
    test('holds the state, flow, re-cache and miss groups in order', () => {
        const groups = buildCacheRow(makeView(NOW)).map((item) =>
            groupText(item),
        );
        expect(groups[0]).toMatch(/^◇ warm 03:00 · ttl 5m · hit \d+%$/);
        expect(groups[1]).toBe('read 152k · wrote 85k');
        expect(groups[2]).toMatch(/^if cold re-caches \d/);
        expect(groups[3]).toBe('misses 1 (expired) · rebuilds 1');
    });

    test('colours the state, the hit rate and the re-cache figure', () => {
        const [state, , recache, misses] = buildCacheRow(makeView(NOW));
        expect(roleOf(state, 'warm')).toBe('ok');
        expect(roleOf(state, 'ttl')).toBe('dim');
        expect(roleOf(recache, 'if cold')).toBe('dim');
        expect(roleOf(misses, 'misses')).toBe('dim');
        expect(recache?.at(-1)?.role).toBe('warn');
    });

    test('counts down as the clock advances and goes cold at zero', () => {
        const at = (now: number): Group | undefined =>
            buildCacheRow(makeView(now))[0];
        expect(groupText(at(NOW))).toContain('warm 03:00');
        expect(groupText(at(NOW + MINUTE_MS))).toContain('warm 02:00');
        expect(groupText(at(NOW + 4 * MINUTE_MS))).toContain('◇ cold');
        expect(roleOf(at(NOW + 2.5 * MINUTE_MS), 'warm')).toBe('warn');
        expect(roleOf(at(NOW + 4 * MINUTE_MS), 'cold')).toBe('bad');
    });

    test('reads a one-hour lifetime as ttl 1h', () => {
        const view: StatusView = {
            ...makeView(NOW),
            step: {
                ...defaults.step,
                requests: [{ ...BASE, at: NOW, cacheWrite1h: 40_000 }],
            },
        };
        const text = groupText(buildCacheRow(view)[0]);
        expect(text).toContain('ttl 1h');
        expect(text).toContain('◇ warm 60:00');
    });

    test('shows n/a with nothing known', () => {
        const view: StatusView = {
            ...makeView(NOW),
            step: { ...defaults.step },
        };
        expect(buildCacheRow(view).map((item) => groupText(item))).toEqual([
            'n/a',
        ]);
    });
});
