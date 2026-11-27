/**
 * Context row: a hand-built view, checked at four widths.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { StatusView } from '../src/surfaces/statusline';
import { buildContextRow } from '../src/surfaces/statusline/row_context';

const FACTS = '50% of 200k · +20k/turn · compaction in ~4 turns';

function makeView(
    samples: number[] = [40_000, 60_000, 80_000, 100_000],
    autoCompact: StatusView['measure']['autoCompact'] = null,
): StatusView {
    return {
        session: defaults.session,
        turn: defaults.turn,
        step: defaults.step,
        measure: {
            ...defaults.measure,
            contextTokens: 100_000,
            contextWindow: 200_000,
            contextPercent: 50,
            autoCompact,
            samples: { ...defaults.measure.samples, context: samples },
        },
        git: defaults.git,
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: 'unicode',
        now: 0,
    };
}

function rowText(view: StatusView, columns: number): string {
    return buildContextRow(view, columns)
        .map((cell) => cell.text)
        .join('');
}

describe('buildContextRow', () => {
    test('shows every part at 200 columns', () => {
        const text = rowText(makeView(), 200);
        expect(text.startsWith('ctx     ')).toBe(true);
        expect(text.endsWith(` ${FACTS}`)).toBe(true);
    });

    test('starts with the dim ctx label', () => {
        const [label] = buildContextRow(makeView(), 200);
        expect(label?.text.trim()).toBe('ctx');
        expect(label?.role).toBe('dim');
    });

    test('puts a warn marker cell in the gauge at the compact threshold', () => {
        const cells = buildContextRow(makeView(), 200).slice(1, 15);
        expect(cells).toHaveLength(14);
        const markers = cells.filter(
            (cell) => cell.text === '·' && cell.role === 'warn',
        );
        expect(markers).toHaveLength(1);
        expect(cells.at(-1)?.text).toBe('·');
    });

    test('keeps gauge and percent whole at 80, 110, 144 and 200 columns', () => {
        for (const columns of [80, 110, 144, 200]) {
            const row = buildContextRow(makeView(), columns);
            const text = row.map((cell) => cell.text).join('');
            expect(displayWidth(text)).toBeLessThanOrEqual(columns);
            expect(row.slice(1, 15)).toHaveLength(14);
            expect(text).toContain('50% of 200k');
        }
    });

    test('puts the dot at the read threshold and counts turns to it', () => {
        const view = makeView(undefined, {
            isEnabled: true,
            thresholdTokens: 120_000,
        });
        const row = buildContextRow(view, 200);
        const cells = row.slice(1, 15);
        const index = cells.findIndex((cell) => cell.role === 'warn');
        expect(index).toBe(8);
        expect(rowText(view, 200)).toContain('compaction in ~1 turns');
    });

    test('draws no dot and no turns left when auto-compaction is off', () => {
        const view = makeView(undefined, {
            isEnabled: false,
            thresholdTokens: 120_000,
        });
        const cells = buildContextRow(view, 200).slice(1, 15);
        expect(cells.some((cell) => cell.role === 'warn')).toBe(false);
        expect(rowText(view, 200)).not.toContain('compaction');
    });

    test('is never wider than its columns down to 20 columns', () => {
        for (let columns = 20; columns <= 60; columns += 1) {
            const text = rowText(makeView(), columns);
            expect(displayWidth(text)).toBeLessThanOrEqual(columns);
        }
        const bare = buildContextRow(makeView(), 22).map((cell) => cell.text);
        expect(bare.join('')).not.toContain('█');
    });

    test('leaves out trend facts with one sample', () => {
        const text = rowText(makeView([100_000]), 200);
        expect(text).toContain('50% of 200k');
        expect(text).not.toContain('/turn');
        expect(text).not.toContain('compaction');
    });

    test('leaves out trend facts when the rise is not positive', () => {
        const text = rowText(makeView([100_000, 90_000, 90_000]), 200);
        expect(text).toContain('50% of 200k');
        expect(text).not.toContain('/turn');
        expect(text).not.toContain('compaction');
    });

    test('drops missing facts without printing null or undefined', () => {
        const view: StatusView = { ...makeView(), measure: defaults.measure };
        const text = rowText(view, 200);
        expect(text).not.toMatch(/null|undefined|NaN/);
        expect(text).not.toContain('%');
        expect(text).not.toContain('compaction');
    });
});
