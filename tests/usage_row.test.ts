/**
 * Usage row: a hand-built view, checked at 80, 110, 144 and 200 columns by
 * display width, then at the drops and with figures that have no value.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import { buildUsageRow } from '../src/surfaces/usage_row';
import type { UsageView } from '../src/surfaces/usage_row';

const HOUR_MS = 3_600_000;
const NOW = 1_800_000_000_000;
const WIDTHS = [80, 110, 144, 200];

function makeView(
    autoCompact: UsageView['measure']['autoCompact'] = null,
): UsageView {
    return {
        config: DEFAULT_CONFIG,
        measure: {
            ...defaults.measure,
            contextTokens: 100_000,
            contextWindow: 200_000,
            contextPercent: 50,
            autoCompact,
            limits: [
                {
                    kind: 'five_hour',
                    percentUsed: 40,
                    resetsAt: NOW + 2 * HOUR_MS,
                },
                {
                    kind: 'seven_day',
                    percentUsed: 20,
                    resetsAt: NOW + 80 * HOUR_MS,
                },
            ],
        },
    };
}

function rowText(view: UsageView, columns: number): string {
    return buildUsageRow(view, columns)
        .map((cell) => cell.text)
        .join('');
}

describe('buildUsageRow', () => {
    test('reads as the gauge then both limits at 200 columns', () => {
        const text = rowText(makeView(), 200);
        expect(text).toStartWith('ctx ');
        expect(text).toMatch(/ctx [━╌╏]+ 50% of 200k/);
        expect(text).toMatch(/5h [━╌]+ 40% → \S+/);
        expect(text).toMatch(/7d [━╌]+ 20% → \S+/);
        expect(text.split('▏')).toHaveLength(3);
        expect(text).not.toContain('pace');
        expect(text).not.toContain('/turn');
    });

    test('splits the groups by a dim divider with two spaces each side', () => {
        const row = buildUsageRow(makeView(), 200);
        const dividers = row.filter((cell) => cell.text === '  ▏  ');
        expect(dividers).toHaveLength(2);
        expect(dividers.every((cell) => cell.role === 'dim')).toBe(true);
    });

    test('is never wider than the window at 80, 110, 144 and 200', () => {
        for (const columns of WIDTHS) {
            expect(
                displayWidth(rowText(makeView(), columns)),
            ).toBeLessThanOrEqual(columns);
        }
    });

    test('keeps all three groups down to 80 columns by shortening the bars', () => {
        const text = rowText(makeView(), 80);
        expect(text).toContain('ctx ');
        expect(text).toContain('5h ');
        expect(text).toContain('7d ');
        const wide = rowText(makeView(), 200);
        expect(text.length).toBeLessThan(wide.length);
    });

    test('drops the 7-day group first, then the 5-hour group', () => {
        const view = makeView();
        const widthOf = (text: string): number => displayWidth(text);
        const three = widthOf(rowText(view, 200));
        let sawTwo = false;
        let sawOne = false;
        for (let columns = three; columns >= 20; columns -= 1) {
            const text = rowText(view, columns);
            expect(widthOf(text)).toBeLessThanOrEqual(columns);
            expect(text).toContain('ctx ');
            expect(text).toContain('50%');
            if (text.includes('5h') && !text.includes('7d')) {
                sawTwo = true;
            }
            if (!text.includes('5h')) {
                sawOne = true;
                expect(text).not.toContain('7d');
            }
            if (text.includes('7d')) {
                expect(text).toContain('5h');
                expect(sawTwo).toBe(false);
            }
        }
        expect(sawTwo).toBe(true);
        expect(sawOne).toBe(true);
    });

    test('puts one warn tick in the gauge at the auto-compact threshold', () => {
        const view = makeView({ isEnabled: true, thresholdTokens: 120_000 });
        const row = buildUsageRow(view, 200);
        const ticks = row.filter((cell) => cell.text === '╏');
        expect(ticks).toHaveLength(1);
        expect(ticks[0]?.role).toBe('warn');
        const text = rowText(view, 200);
        expect(text).toMatch(/ctx ━{8}╌╏╌{6} 50%/);
    });

    test('draws no tick when auto-compaction is off', () => {
        const view = makeView({ isEnabled: false, thresholdTokens: 120_000 });
        expect(rowText(view, 200)).not.toContain('╏');
    });

    test('shows a dim dash for figures that have no value yet', () => {
        const view: UsageView = {
            config: DEFAULT_CONFIG,
            measure: defaults.measure,
        };
        const row = buildUsageRow(view, 200);
        const text = row.map((cell) => cell.text).join('');
        expect(text).not.toMatch(/null|undefined|NaN|%/);
        expect(text.match(/—/g)).toHaveLength(3);
        const dashes = row.filter((cell) => cell.text === '—');
        expect(dashes.every((cell) => cell.role === 'dim')).toBe(true);
    });

    test('shows a dash for a window the session does not report', () => {
        const view = makeView();
        view.measure = {
            ...view.measure,
            limits: view.measure.limits.slice(1),
        };
        const text = rowText(view, 200);
        expect(text).toMatch(/5h [╌]+ —/);
        expect(text).toMatch(/7d [━╌]+ 20%/);
    });

    test('keeps the gauge alone down to its figures with no tape', () => {
        for (let columns = 16; columns <= 40; columns += 1) {
            const text = rowText(makeView(), columns);
            expect(displayWidth(text)).toBeLessThanOrEqual(columns);
            expect(text).toContain('50%');
        }
    });
});
