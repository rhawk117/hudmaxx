/**
 * Status line surface: buildRows is pure and capped by the row limit, and the
 * render hook draws the three rows through the kit.
 */
import { describe, expect, mock, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { LABEL_WIDTH } from '../src/render/groups';
import { displayWidth } from '../src/render/width';
import { resolveTheme } from '../src/palette/themes';
import { DEFAULT_CONFIG } from '../src/signals/config';
import { ROWS, buildRows } from '../src/surfaces/statusline';
import type { StatusView } from '../src/surfaces/statusline';

const COLUMNS = 120;
const WIDTHS = [80, 110, 144, 200];

function rowText(cells: ReadonlyArray<{ text: string }>): string {
    return cells.map((cell) => cell.text).join('');
}

function makeView(): StatusView {
    return {
        session: defaults.session,
        turn: defaults.turn,
        step: defaults.step,
        measure: defaults.measure,
        git: defaults.git,
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: DEFAULT_CONFIG.glyphs,
        now: 0,
    };
}

describe('buildRows', () => {
    test('has three slots: model, tokens and cache, no ctx or limits row', () => {
        expect(ROWS).toHaveLength(3);
        const rows = buildRows(makeView(), COLUMNS, 5);
        expect(rows).toHaveLength(3);
        const labels = rows.map((row) => row[0]?.text.trim());
        expect(labels).not.toContain('ctx');
        expect(labels).not.toContain('limits');
    });

    test('never returns more rows than the limit, dropping from the bottom', () => {
        const full = buildRows(makeView(), COLUMNS, 5);
        const rows = buildRows(makeView(), COLUMNS, 2);
        expect(rows).toHaveLength(2);
        expect(rows).toEqual(full.slice(0, 2));
    });

    test('returns no rows where none is to spare', () => {
        expect(buildRows(makeView(), COLUMNS, 0)).toEqual([]);
    });
});

describe('row alignment', () => {
    test('every row starts its first group after one label column', () => {
        for (const columns of WIDTHS) {
            for (const row of buildRows(makeView(), columns, 5)) {
                expect(displayWidth(row[0]?.text ?? '')).toBe(LABEL_WIDTH);
            }
        }
    });

    test('no row is wider than the columns or ends in a separator', () => {
        for (const columns of WIDTHS) {
            for (const row of buildRows(makeView(), columns, 5)) {
                const text = rowText(row);
                expect(displayWidth(text)).toBeLessThanOrEqual(columns);
                expect(row.length === 1 || text === text.trimEnd()).toBe(true);
                expect(text.endsWith('·')).toBe(false);
            }
        }
    });

    test('the tokens row keeps single spaces around the dot', () => {
        const text = rowText(buildRows(makeView(), 200, 5)[1] ?? []);
        expect(text).toContain('in 0 · cache r 0');
        expect(text).not.toContain('  ·  ');
    });
});

describe('registerStatusLine', () => {
    test('draws the first cell of each of the three rows', async ($, on) => {
        mock.clock(on);
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'StatusLine',
            requestId: 'site:status-line',
            props: {
                text: null,
                isManaged: false,
                isWorking: false,
                maxRows: 5,
                columns: COLUMNS,
            },
            viewport: { columns: COLUMNS, rows: 40 },
        });
        for (const row of buildRows(makeView(), COLUMNS, 5)) {
            const text = row[0]?.text;
            expect(m.find({ type: 'Text', text })).toBeDefined();
        }
        expect(await m.keepsBeneath()).toBe(false);
        await m.unmount();
    });
});
