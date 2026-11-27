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

const SEPARATOR = '  ';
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
        .join(SEPARATOR);
}

describe('buildCacheRow', () => {
    test('shows every cell at 200 columns', () => {
        const text = rowText(makeView(NOW), 200);
        expect(text).toContain('cache 3m00s left');
        expect(text).toContain('ttl 5m00s');
        expect(text).toMatch(/hit \d+%/);
        expect(text).toContain('miss 1 (expired)');
        expect(text).toContain('rebuilds 1');
        expect(text).toContain('written 85k');
        expect(text).toMatch(/API-eq \$\d+\.\d+ if cold/);
    });

    test('fits 80, 110, 144 and 200 columns', () => {
        for (const columns of [80, 110, 144, 200]) {
            const text = rowText(makeView(NOW), columns);
            expect(displayWidth(text)).toBeLessThanOrEqual(columns);
            expect(text).toContain('left');
        }
    });

    test('counts down as the clock advances and goes cold at zero', () => {
        const first = rowText(makeView(NOW), 200);
        const later = rowText(makeView(NOW + MINUTE_MS), 200);
        const cold = rowText(makeView(NOW + 4 * MINUTE_MS), 200);
        expect(first).toContain('cache 3m00s left');
        expect(later).toContain('cache 2m00s left');
        expect(cold).toContain('cache cold');
    });

    test('drops missing facts without printing null, undefined or NaN', () => {
        const view: StatusView = {
            ...makeView(NOW),
            step: { ...defaults.step },
        };
        const text = rowText(view, 200);
        expect(text).not.toMatch(/null|undefined|NaN/);
        expect(text).not.toContain('left');
        expect(text).not.toContain('API-eq');
    });
});
