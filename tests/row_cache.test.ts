/**
 * Cache row: a hand-built view, checked at four widths and as the clock moves.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { StatusView } from '../src/surfaces/statusline';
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
        step: { ...defaults.step, requests: REQUESTS },
        measure: defaults.measure,
        git: defaults.git,
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: 'unicode',
        now,
    };
}

function rowText(view: StatusView, columns: number): string {
    return buildCacheRow(view, columns)
        .map((cell) => cell.text)
        .join('');
}

describe('buildCacheRow', () => {
    test('shows every cell at 200 columns after the label', () => {
        const cells = buildCacheRow(makeView(NOW), 200);
        expect(cells[0]?.text.trim()).toBe('cache');
        expect(cells[0]?.role).toBe('dim');
        const text = rowText(makeView(NOW), 200);
        expect(text).toContain('◇ warm 03:00');
        expect(text).toContain('ttl 5m');
        expect(text).toMatch(/hit \d+%/);
        expect(text).toContain('misses 1 (expired)');
        expect(text).toContain('rebuilds 1');
        expect(text).toContain('written 85k');
        expect(text).toMatch(/if cold re-caches \d+/);
    });

    test('fits 80, 110, 144 and 200 columns and drops facts in order', () => {
        for (const columns of [80, 110, 144, 200]) {
            const text = rowText(makeView(NOW), columns);
            expect(displayWidth(text)).toBeLessThanOrEqual(columns);
            expect(text).toContain('warm');
            expect(text).toMatch(/hit \d+%/);
            expect(text).toContain('misses 1');
        }
        const text80 = rowText(makeView(NOW), 80);
        expect(text80).not.toContain('written');
        expect(text80).not.toContain('rebuilds');
        const full = rowText(makeView(NOW), 200);
        const mid = full.length - 'written 85k'.length - 3;
        expect(rowText(makeView(NOW), mid)).not.toContain('written');
        expect(rowText(makeView(NOW), mid)).toContain('rebuilds');
    });

    test('counts down as the clock advances and goes cold at zero', () => {
        const first = rowText(makeView(NOW), 200);
        const later = rowText(makeView(NOW + MINUTE_MS), 200);
        const cold = rowText(makeView(NOW + 4 * MINUTE_MS), 200);
        expect(first).toContain('warm 03:00');
        expect(later).toContain('warm 02:00');
        expect(cold).toContain('◇ cold');
    });

    test('reads a one-hour lifetime as ttl 1h', () => {
        const view: StatusView = {
            ...makeView(NOW),
            step: {
                ...defaults.step,
                requests: [{ ...BASE, at: NOW, cacheWrite1h: 40_000 }],
            },
        };
        const text = rowText(view, 200);
        expect(text).toContain('ttl 1h');
        expect(text).toContain('◇ warm 60:00');
    });

    test('drops missing facts without printing null, undefined or NaN', () => {
        const view: StatusView = {
            ...makeView(NOW),
            step: { ...defaults.step },
        };
        const text = rowText(view, 200);
        expect(text).not.toMatch(/null|undefined|NaN/);
        expect(text).not.toContain('warm');
        expect(text).not.toContain('re-caches');
    });
});
