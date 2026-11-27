/**
 * Status line surface: buildRows is pure and capped by the row limit, and the
 * render hook draws the five rows through the kit.
 */
import { describe, expect, mock, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { DEFAULT_CONFIG } from '../src/signals/config';
import { ROWS, buildRows } from '../src/surfaces/statusline';
import type { StatusView } from '../src/surfaces/statusline';

const COLUMNS = 120;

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
    test('has five slots and builds five rows when the site allows five', () => {
        expect(ROWS).toHaveLength(5);
        expect(buildRows(makeView(), COLUMNS, 5)).toHaveLength(5);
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

describe('registerStatusLine', () => {
    test('draws the first cell of each of the five rows', async ($, on) => {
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
