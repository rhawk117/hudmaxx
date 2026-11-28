/**
 * Limits tab at 71 and 156 columns with both windows, one window and none,
 * plus the usage bar: a row per window with bar, percent, pace and the New
 * York reset time, and n/a for a window the session does not report.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { RateLimit } from '../src/adapter/state';
import { GAUGE_GLYPHS } from '../src/palette/glyphs';
import { resolveTheme } from '../src/palette/themes';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { PaneView } from '../src/surfaces/pane/view';
import { limitsRows, usageBar } from '../src/surfaces/pane/tab_limits';

const WIDTHS = [71, 156];
const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 0, 14, 12, 0, 0);

const FIVE: RateLimit = {
    kind: 'five_hour',
    percentUsed: 12,
    resetsAt: NOW + 2 * HOUR,
};
const SEVEN: RateLimit = {
    kind: 'seven_day',
    percentUsed: 64,
    resetsAt: NOW + 120 * HOUR,
};

function viewWith(limits: RateLimit[]): PaneView {
    return {
        tools: defaults.tools,
        step: defaults.step,
        agents: defaults.agents,
        measure: { ...defaults.measure, limits },
        pane: defaults.pane,
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: DEFAULT_CONFIG.glyphs,
        now: NOW,
    };
}

function lines(view: PaneView, columns: number): string[] {
    return limitsRows(view, columns, 10).map((row) =>
        row.map((cell) => cell.text).join(''),
    );
}

describe('usageBar', () => {
    test('fills in proportion and always has the width asked', () => {
        const { filled, empty } = GAUGE_GLYPHS;
        expect(usageBar(0, 10)).toBe(empty.repeat(10));
        expect(usageBar(50, 10)).toBe(filled.repeat(5) + empty.repeat(5));
        expect(usageBar(100, 10)).toBe(filled.repeat(10));
    });

    test('clamps a percent outside 0 to 100 and a bad width gives nothing', () => {
        expect(usageBar(180, 4)).toBe(GAUGE_GLYPHS.filled.repeat(4));
        expect(usageBar(-5, 4)).toBe(GAUGE_GLYPHS.empty.repeat(4));
        expect(usageBar(Number.NaN, 4)).toBe(GAUGE_GLYPHS.empty.repeat(4));
        expect(usageBar(50, 0)).toBe('');
    });
});

describe('limitsRows', () => {
    test('both windows give a row each with bar, percent and reset', () => {
        for (const columns of WIDTHS) {
            const out = lines(viewWith([FIVE, SEVEN]), columns);
            expect(out).toHaveLength(2);
            expect(out[0]).toMatch(/^5h \S+ 12%/);
            expect(out[1]).toMatch(/^7d \S+ 64%/);
            expect(out[0]).toContain('→ Wed 09:00');
            expect(out[1]).toContain('→ Mon 07:00');
            for (const line of out) {
                expect(displayWidth(line)).toBeLessThanOrEqual(columns);
                expect(line).not.toMatch(/null|NaN|undefined/);
            }
        }
    });

    test('pace is a ratio and draws in the warn role above the limit', () => {
        const rows = limitsRows(viewWith([FIVE, SEVEN]), 156, 10);
        const texts = rows.map((row) => row.map((cell) => cell.text).join(''));
        expect(texts[0]).toContain('0.2×');
        expect(texts[1]).toContain('2.2×');
        expect(rows[0]?.[0]?.role).toBe('text');
        expect(rows[1]?.[0]?.role).toBe('warn');
    });

    test('one window shows n/a for the other', () => {
        for (const columns of WIDTHS) {
            const out = lines(viewWith([SEVEN]), columns);
            expect(out[0]).toBe('5h n/a');
            expect(out[1]).toMatch(/^7d \S+ 64%/);
        }
    });

    test('no windows gives two n/a rows', () => {
        for (const columns of WIDTHS) {
            expect(lines(viewWith([]), columns)).toEqual(['5h n/a', '7d n/a']);
        }
    });

    test('a window with no reset time shows bar and percent only', () => {
        const limit: RateLimit = { ...SEVEN, resetsAt: null };
        const out = lines(viewWith([limit]), 156);
        expect(out[1]).toMatch(/^7d \S+ 64%\s*$/);
    });

    test('the bar is the same width on both rows so columns align', () => {
        const out = lines(viewWith([FIVE, SEVEN]), 156);
        expect(out[0]?.indexOf('%')).toBe(out[1]?.indexOf('%'));
    });

    test('maxRows of 1 keeps the five-hour row and 0 gives none', () => {
        const view = viewWith([FIVE, SEVEN]);
        expect(limitsRows(view, 71, 1)).toHaveLength(1);
        expect(limitsRows(view, 71, 0)).toEqual([]);
    });
});
