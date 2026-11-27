/**
 * Tools tab header at 71 and 156 columns: one group per tool, most used
 * first, dashes for missing durations, wrapping without cutting a group.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { ToolCall } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { PaneView } from '../src/surfaces/pane';
import { toolsHeader, toolsTab } from '../src/surfaces/pane/tab_tools';

const WIDTHS = [71, 156];

function call(
    tool: string,
    status: ToolCall['status'],
    durationMs: number | null,
): ToolCall {
    return {
        id: `${tool}-${status}-${String(durationMs)}`,
        at: 0,
        turn: 1,
        agentId: null,
        tool,
        target: '',
        result: '',
        durationMs,
        status,
        error: null,
        fingerprint: '',
    };
}

function viewWith(feed: ToolCall[]): PaneView {
    return {
        tools: { ...defaults.tools, feed },
        step: defaults.step,
        agents: defaults.agents,
        measure: defaults.measure,
        pane: defaults.pane,
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: DEFAULT_CONFIG.glyphs,
        now: 0,
    };
}

function lines(view: PaneView, columns: number): string[] {
    return toolsHeader(view, columns).map((row) =>
        row.map((cell) => cell.text).join(''),
    );
}

const FEED = [
    call('Bash', 'ok', 100),
    call('Bash', 'failed', 300),
    call('Bash', 'ok', 200),
    call('Bash', 'ok', 400),
    call('Read', 'ok', 10),
    call('Edit', 'running', null),
    call('mcp__server__lookup', 'ok', 1500),
];

describe('toolsHeader', () => {
    test('shows count, median, max and error rate, most used first', () => {
        const text = lines(viewWith(FEED), 156).join('\n');
        expect(text).toContain('Bash 4 med 250ms max 400ms err 25%');
        expect(text.indexOf('Bash')).toBeLessThan(text.indexOf('Read'));
    });

    test('a tool with no finished call shows dashes', () => {
        const text = lines(viewWith(FEED), 156).join('\n');
        expect(text).toContain('Edit 1 med - max - err 0%');
    });

    test('no calls leaves the label row and no tool groups', () => {
        const rows = toolsHeader(viewWith([]), 71);
        expect(rows).toHaveLength(1);
        expect(rows[0]?.[0]?.text).toBe('tools');
        expect(lines(viewWith([]), 71).join('')).not.toMatch(
            /null|NaN|undefined/u,
        );
    });

    test('each row fits the width and no group is cut', () => {
        for (const columns of WIDTHS) {
            const rows = lines(viewWith(FEED), columns);
            for (const row of rows) {
                expect(displayWidth(row)).toBeLessThanOrEqual(columns);
            }
            const text = rows.join('\n');
            expect(text).toContain('err 25%');
            expect(text.match(/err /gu)).toHaveLength(4);
        }
    });

    test('a narrow width wraps to more rows than a wide one', () => {
        const narrow = toolsHeader(viewWith(FEED), 71).length;
        const wide = toolsHeader(viewWith(FEED), 156).length;
        expect(narrow).toBeGreaterThan(wide);
    });
});

describe('toolsTab', () => {
    test('builds the header rows', () => {
        const view = viewWith(FEED);
        const header = toolsHeader(view, 71);
        expect(toolsTab(view, 71, 20).slice(0, header.length)).toEqual(header);
    });
});
