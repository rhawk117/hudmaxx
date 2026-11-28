/**
 * Status line surface: buildRows is pure and capped by the row limit, and the
 * render hook draws the three rows through the kit.
 */
import { describe, expect, mock, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { branchGlyph } from '../src/palette/glyphs';
import { resolveTheme } from '../src/palette/themes';
import { LABEL_WIDTH } from '../src/render/groups';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import { ROWS, buildRows } from '../src/surfaces/statusline';
import type { StatusView } from '../src/surfaces/statusline/view';

const COLUMNS = 120;
const WIDTHS = [80, 110, 144, 200];
const LABELS = ['model', 'tokens', 'cache'];
const PREFIX = LABEL_WIDTH + 2;

function rowText(cells: ReadonlyArray<{ text: string }>): string {
    return cells.map((cell) => cell.text).join('');
}

function makeView(): StatusView {
    return {
        session: {
            ...defaults.session,
            model: 'claude-opus-5-5',
            version: '2.1.332',
            startedAt: 0,
        },
        turn: { ...defaults.turn, number: 3, totalWallMs: 60_000 },
        step: {
            ...defaults.step,
            effort: 'high',
            requestCount: 18,
            totals: { ...defaults.step.totals, cacheRead: 152_000 },
            requests: [
                {
                    at: 3_540_000,
                    model: 'claude-opus-5-5',
                    apiMs: 100,
                    agentId: null,
                    input: 10,
                    output: 10,
                    cacheRead: 40_000,
                    cacheWrite5m: 0,
                    cacheWrite1h: 41_000,
                },
            ],
        },
        measure: {
            ...defaults.measure,
            costUsd: 12,
            baselineCostUsd: 0,
            linesAdded: 156,
            linesRemoved: 23,
        },
        git: {
            ...defaults.git,
            branch: 'feat/hud',
            ahead: 2,
            changed: 3,
            untracked: 1,
            prState: 'REVIEW_REQUIRED',
        },
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: DEFAULT_CONFIG.glyphs,
        now: 3_600_000,
    };
}

describe('buildRows', () => {
    test('has three slots: model, tokens and cache, no ctx or limits row', () => {
        expect(ROWS.map((row) => row.label)).toEqual(LABELS);
        const rows = buildRows(makeView(), COLUMNS, 5);
        const labels = rows.map((row) => row[0]?.text.trim());
        expect(labels).toEqual(LABELS);
    });

    test('keeps model, then cache, then tokens as the limit falls', () => {
        const labels = (limit: number): Array<string | undefined> =>
            buildRows(makeView(), COLUMNS, limit).map((row) =>
                row[0]?.text.trim(),
            );
        expect(labels(2)).toEqual(['model', 'cache']);
        expect(labels(1)).toEqual(['model']);
        expect(labels(0)).toEqual([]);
    });
});

describe('row alignment', () => {
    test('every row opens with the indent and one dim label column', () => {
        for (const columns of WIDTHS) {
            for (const row of buildRows(makeView(), columns, 5)) {
                expect(row[0]?.text.startsWith('  ')).toBe(true);
                expect(row[0]?.role).toBe('dim');
                expect(displayWidth(row[0]?.text ?? '')).toBe(PREFIX);
            }
        }
    });

    test('no row is wider than the columns at 80, 110, 144 and 200', () => {
        for (const columns of WIDTHS) {
            for (const row of buildRows(makeView(), columns, 5)) {
                expect(displayWidth(rowText(row))).toBeLessThanOrEqual(columns);
            }
        }
    });

    test('the second group starts at one column in all three rows', () => {
        for (const set of ['unicode', 'nerd'] as const) {
            const probes = [branchGlyph(set), '$', 'read'];
            for (const columns of WIDTHS) {
                const rows = buildRows(
                    { ...makeView(), glyphs: set },
                    columns,
                    5,
                );
                const starts = rows.map((row, index) => {
                    const text = rowText(row);
                    const at = text.indexOf(probes[index] ?? '', PREFIX);
                    expect(at).toBeGreaterThan(PREFIX);
                    return displayWidth(text.slice(0, at));
                });
                const [first = 0] = starts;
                expect(first).toBeGreaterThan(PREFIX);
                expect(
                    starts,
                    `${set} ${rows.map((item) => rowText(item)).join('|')}`,
                ).toEqual([first, first, first]);
            }
        }
    });

    test('draws the version only from 144 columns', () => {
        const at110 = rowText(buildRows(makeView(), 110, 5)[0] ?? []);
        const at200 = rowText(buildRows(makeView(), 200, 5)[0] ?? []);
        expect(at110).not.toContain('v2.1.332');
        expect(at200).toContain('v2.1.332');
    });
});

describe('registerStatusLine', () => {
    test('draws the first cell of each of the three rows', async ($, on) => {
        mock.clock(on);
        on('state.get', (_api, e) => {
            const { key } = e as unknown as { key: string };
            const value =
                key === 'step'
                    ? { ...defaults.step, model: 'claude-opus-5-5' }
                    : undefined;
            return { value: { value, version: 1 } };
        });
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
        const name = await m.find({ type: 'Text', text: /Opus/ });
        expect(name?.props.weight).toBe('bold');
        const label = await m.find({ type: 'Text', text: /model/ });
        expect(label?.props.weight).toBeUndefined();
        expect(await m.keepsBeneath()).toBe(false);
        await m.unmount();
    });

    test('draws three rows when mounted with maxRows 3', async ($, on) => {
        mock.clock(on);
        on('state.get', () => ({ value: { value: undefined, version: 1 } }));
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'StatusLine',
            requestId: 'site:status-line',
            props: {
                text: null,
                isManaged: false,
                isWorking: false,
                maxRows: 3,
                columns: COLUMNS,
            },
            viewport: { columns: COLUMNS, rows: 40 },
        });
        for (const label of LABELS) {
            expect(await m.find({ type: 'Text', text: label })).toBeDefined();
        }
        await m.unmount();
    });
});
