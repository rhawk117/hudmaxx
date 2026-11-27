/**
 * Tools tab live feed at 71 and 156 columns: an ok, a failed and a running
 * call, each row within the width, the error under its call.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { ToolCall } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { PaneView } from '../src/surfaces/pane';
import { toolsTab } from '../src/surfaces/pane/tab_tools';
import { feedRows } from '../src/surfaces/pane/tools_feed';

const WIDTHS = [71, 156];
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
    test('every row fits the width', () => {
        for (const columns of WIDTHS) {
            for (const line of lines(columns)) {
                expect(displayWidth(line)).toBeLessThanOrEqual(columns);
            }
        }
    });

    test('a failed call has its error on an indented row under it', () => {
        for (const columns of WIDTHS) {
            const rows = feedRows(viewWith(FEED), columns, 20);
            expect(rows).toHaveLength(4);
            const error = rows[2] ?? [];
            expect(error[0]?.text).toBe('  ');
            expect(error[1]?.role).toBe('bad');
            expect(error[1]?.text).toContain('ENOENT');
        }
    });

    test('a running call is accent colored with elapsed time', () => {
        const rows = feedRows(viewWith(FEED), 156, 20);
        const running = rows[3] ?? [];
        const colored = running.filter((cell) => cell.text.trim() !== '');
        expect(colored.every((cell) => cell.role === 'accent')).toBe(true);
        expect(lines(156)[3]).toContain('2.5s');
    });

    test('narrow rows drop the result first and keep the agent', () => {
        expect(lines(156)[0]).toContain('exit 0');
        expect(lines(156)[1]).toContain('reviewer');
        expect(lines(71)[0]).not.toContain('exit 0');
        expect(lines(71)[1]).toContain('reviewer');
        expect(lines(156)[0]).toContain('main');
    });

    test('keeps the last maxRows rows and prints no placeholders', () => {
        expect(feedRows(viewWith(FEED), 71, 2)).toHaveLength(2);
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
