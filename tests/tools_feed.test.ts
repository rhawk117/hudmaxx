/**
 * Tools tab live feed table at 71 and 156 columns: header, alignment, elapsed
 * time, agent color, error row, running highlight and column dropping.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { ToolCall } from '../src/adapter/state';
import { statusGlyph } from '../src/palette/glyphs';
import { resolveTheme } from '../src/palette/themes';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { PaneView } from '../src/surfaces/pane';
import { toolsTab } from '../src/surfaces/pane/tab_tools';
import { feedRows } from '../src/surfaces/pane/tools_feed';

const WIDTHS = [71, 156];
const GLYPHS = DEFAULT_CONFIG.glyphs;
const START = Date.UTC(2026, 0, 1, 12, 0, 0);

function call(overrides: Partial<ToolCall>): ToolCall {
    return {
        id: 'id',
        at: START,
        turn: 1,
        agentId: null,
        tool: 'Bash',
        target: 'bun run lint --fix src/surfaces/pane/tools_feed.ts',
        result: 'exit 0',
        durationMs: 120,
        status: 'ok',
        error: null,
        sinceTurnMs: null,
        fingerprint: '',
        ...overrides,
    };
}

const FEED: ToolCall[] = [
    call({ id: 'a' }),
    call({
        id: 'b',
        tool: 'Read',
        status: 'failed',
        error: 'ENOENT: no such file or directory, open /missing/file.ts',
        agentId: 'worker',
    }),
    call({
        id: 'c',
        tool: 'Edit',
        status: 'running',
        durationMs: null,
        at: START + 1000,
    }),
];

function viewWith(feed: ToolCall[]): PaneView {
    return {
        tools: { ...defaults.tools, feed },
        step: defaults.step,
        agents: [
            {
                id: 'worker',
                name: 'reviewer',
                type: 'general',
                model: null,
                startedAt: 0,
                endedAt: null,
                currentTool: null,
                currentTarget: null,
            },
        ],
        measure: defaults.measure,
        pane: defaults.pane,
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: DEFAULT_CONFIG.glyphs,
        now: START + 3500,
    };
}

function lines(columns: number, maxRows = 20): string[] {
    return feedRows(viewWith(FEED), columns, maxRows).map((row) =>
        row.map((cell) => cell.text).join(''),
    );
}

describe('feedRows', () => {
    test('starts with the header row and every row fits the width', () => {
        for (const columns of WIDTHS) {
            const all = lines(columns);
            expect(all[0]?.replace(/\s+/gu, ' ').trim()).toBe(
                'time agent tool target result dur',
            );
            for (const line of all) {
                expect(displayWidth(line)).toBeLessThanOrEqual(columns);
            }
        }
    });

    test('columns line up under the header', () => {
        const all = lines(156);
        const at = all[0]?.indexOf('target') ?? -1;
        expect(at).toBeGreaterThan(0);
        expect(all[1]?.slice(at, at + 6)).toBe('bun ru');
        expect(all[0]?.indexOf('tool')).toBe(all[1]?.indexOf('▶'));
    });

    test('time is elapsed in the turn and the status mark ends the row', () => {
        const all = lines(156);
        expect(all[1]?.startsWith('0:00')).toBe(true);
        expect(all[4]?.startsWith('0:01')).toBe(true);
        expect(all[1]?.trimEnd().endsWith(statusGlyph('ok', GLYPHS))).toBe(
            true,
        );
        expect(all[2]?.trimEnd().endsWith(statusGlyph('failed', GLYPHS))).toBe(
            true,
        );
    });

    test('the agent name is in its type color', () => {
        const rows = feedRows(viewWith(FEED), 156, 20);
        const named = rows[2]?.find((entry) => entry.text.includes('reviewer'));
        expect(named?.role).toBe('agentGeneral');
    });

    test('the time column reads the figure from the turn start', () => {
        const feed = [
            call({ id: 'x', sinceTurnMs: 40_000 }),
            call({ id: 'y' }),
        ];
        const rows = feedRows(viewWith(feed), 156, 20);
        expect(rows[1]?.[0]?.text.trim()).toBe('0:40');
        expect(rows[2]?.[0]?.text.trim()).toBe('0:00');
    });

    test('a failed call has its error on an indented row under it', () => {
        for (const columns of WIDTHS) {
            const rows = feedRows(viewWith(FEED), columns, 20);
            expect(rows).toHaveLength(5);
            const error = rows[3] ?? [];
            expect(error[0]?.text.trim()).toBe('');
            expect(error[1]?.role).toBe('bad');
            expect(error[1]?.text.startsWith('└ ENOENT')).toBe(true);
        }
    });

    test('the error row is indented under the tool column at every width', () => {
        for (const columns of [36, 45, 54, 71, 156]) {
            const rows = feedRows(viewWith(FEED), columns, 20);
            const header = rows[0]?.map((entry) => entry.text).join('') ?? '';
            const toolAt = header.indexOf('tool');
            const error = rows[3] ?? [];
            const text = error.map((entry) => entry.text).join('');
            expect(text.indexOf('└')).toBe(toolAt + 2);
            for (const row of rows) {
                const line = row.map((entry) => entry.text).join('');
                expect(displayWidth(line)).toBeLessThanOrEqual(columns);
            }
        }
    });

    test('a running call is accent colored with elapsed time', () => {
        const rows = feedRows(viewWith(FEED), 156, 20);
        const running = rows[4] ?? [];
        const colored = running.filter(
            (entry) =>
                entry.text.trim() !== '' && entry.role !== 'agentGeneral',
        );
        expect(colored.every((entry) => entry.role === 'accent')).toBe(true);
        expect(lines(156)[4]).toContain('2.5s');
    });

    test('narrow panes drop result, then agent, then time', () => {
        expect(lines(156)[1]).toContain('exit 0');
        expect(lines(156)[1]).toContain('main');
        expect(lines(71)[1]).toContain('exit 0');
        expect(lines(71)[1]).toContain('main');
        const mid = lines(54);
        expect(mid[0]).not.toContain('result');
        expect(mid[0]).toContain('agent');
        const tight = lines(45);
        expect(tight[0]).not.toContain('result');
        expect(tight[0]).not.toContain('agent');
        expect(tight[0]).toContain('time');
        const tiny = lines(36);
        expect(tiny[0]).not.toContain('time');
        for (const part of ['tool', 'target']) {
            expect(tiny[0]).toContain(part);
        }
        expect(tiny[1]?.trimEnd().endsWith(statusGlyph('ok', GLYPHS))).toBe(
            true,
        );
        for (const line of tiny) {
            expect(displayWidth(line)).toBeLessThanOrEqual(36);
        }
    });

    test('keeps the header and the last rows, with no placeholders', () => {
        expect(feedRows(viewWith(FEED), 71, 2)).toHaveLength(2);
        expect(feedRows(viewWith(FEED), 71, 1)).toHaveLength(1);
        expect(feedRows(viewWith([]), 71, 5)).toEqual([]);
        expect(lines(71).join('')).not.toMatch(/null|NaN|undefined/u);
    });
});

describe('toolsTab', () => {
    test('puts the feed after the header rows', () => {
        const rows = toolsTab(viewWith(FEED), 156, 30);
        expect(rows.length).toBeGreaterThan(4);
        expect(rows.at(-1)?.[0]?.text).toContain(':');
    });
});
