/**
 * Tools box at 80, 110, 144 and 200 columns: exact row widths, the tabs in
 * the top border, the Tools table's column drops and its row details.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { ToolCall } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import type { Cell } from '../src/render/layout';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { PaneTab } from '../src/surfaces/pane';
import { toolsBox } from '../src/surfaces/tools_box';
import type { ToolsBoxView } from '../src/surfaces/tools_box';

const WIDTHS = [80, 110, 144, 200];
const TABS: PaneTab[] = ['tools', 'cache', 'agents', 'limits'];

function call(over: Partial<ToolCall>): ToolCall {
    return {
        id: 'c1',
        at: 1000,
        turn: 1,
        agentId: null,
        tool: 'Grep',
        target: '"expiresAt" src/**',
        result: '12 hits',
        sinceTurnMs: 3000,
        durationMs: 38,
        status: 'ok',
        error: null,
        fingerprint: 'f',
        ...over,
    };
}

function viewOf(tab: PaneTab, feed: ToolCall[], turn = 1): ToolsBoxView {
    return {
        turn,
        tools: { ...defaults.tools, feed },
        step: defaults.step,
        agents: defaults.agents,
        measure: defaults.measure,
        pane: { ...defaults.pane, tab },
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: DEFAULT_CONFIG.glyphs,
        now: 5000,
    };
}

function lines(rows: Cell[][]): string[] {
    return rows.map((row) => row.map((entry) => entry.text).join(''));
}

const MIXED: ToolCall[] = [
    call({ id: 'a' }),
    call({
        id: 'b',
        tool: 'Bash',
        target: 'bun test cache',
        result: 'exit 1',
        sinceTurnMs: 18000,
        durationMs: 2100,
        status: 'failed',
        error: 'expected 180 to equal 3612',
    }),
    call({
        id: 'c',
        tool: 'Bash',
        target: 'x'.repeat(120),
        result: '',
        sinceTurnMs: 42000,
        durationMs: null,
        status: 'running',
    }),
];

describe('toolsBox', () => {
    test('every row is exactly as wide as the window for every tab', () => {
        for (const width of WIDTHS) {
            for (const tab of TABS) {
                const out = lines(toolsBox(viewOf(tab, MIXED), width));
                for (const line of out) {
                    expect(displayWidth(line)).toBe(width);
                }
            }
        }
    });

    test('the title and the four tabs sit in the top border with a badge', () => {
        const top = lines(toolsBox(viewOf('cache', MIXED), 110))[0] ?? '';
        expect(top.startsWith('┌─ cache ─')).toBe(true);
        expect(top.endsWith(' ─┐')).toBe(true);
        expect(top).toContain('[2 Cache]');
        expect(top).toContain('1 Tools');
        expect(top).toContain('4 Limits');
        const tools = lines(toolsBox(viewOf('tools', MIXED), 110))[0] ?? '';
        expect(tools).toContain('tools · live · all agents');
        expect(tools).toContain('[1 Tools]');
    });

    test('the table drops dur, then result, then agent as the width shrinks', () => {
        const wide = lines(toolsBox(viewOf('tools', MIXED), 200))[1] ?? '';
        expect(wide).toContain('agent');
        expect(wide).toContain('result');
        expect(wide).toContain('dur');
        const heads = (width: number): string =>
            lines(toolsBox(viewOf('tools', MIXED), width))[1] ?? '';
        expect(heads(60)).not.toContain('dur');
        expect(heads(60)).toContain('result');
        expect(heads(50)).not.toContain('result');
        expect(heads(50)).toContain('agent');
        expect(heads(44)).not.toContain('agent');
        expect(heads(44)).toContain('target');
    });

    test('a long target ends in an ellipsis', () => {
        const out = lines(toolsBox(viewOf('tools', MIXED), 80));
        const row = out.find((line) => line.includes('xxxx')) ?? '';
        expect(row).toContain('…');
    });

    test('a failed call has its error under it and a running call shows a warn star', () => {
        const rows = toolsBox(viewOf('tools', MIXED), 144);
        const out = lines(rows);
        const failed = out.findIndex((line) => line.includes('exit 1'));
        expect(out[failed + 1]).toContain('└ expected 180 to equal 3612');
        const running = rows.flat().find((entry) => entry.text.startsWith('✦'));
        expect(running?.role).toBe('warn');
    });

    test('keeps the last six calls of the turn only', () => {
        const feed = Array.from({ length: 9 }, (_item, index) =>
            call({ id: String(index), target: `target-${String(index)}` }),
        );
        const text = lines(toolsBox(viewOf('tools', feed), 144)).join('\n');
        expect(text).not.toContain('target-2');
        expect(text).toContain('target-3');
        expect(text).toContain('target-8');
    });

    test('a current turn with no calls yet does not show the previous turn', () => {
        const rows = toolsBox(viewOf('tools', MIXED, 2), 110);
        expect(rows).toHaveLength(3);
        expect(lines(rows)[1]).toContain('no tool calls this turn');
        expect(lines(rows).join('\n')).not.toContain('bun test');
    });

    test('a turn with no calls shows one dim line', () => {
        const rows = toolsBox(viewOf('tools', []), 110);
        expect(rows).toHaveLength(3);
        expect(lines(rows)[1]).toContain('no tool calls this turn');
        expect(rows[1]?.[1]?.role).toBe('dim');
    });
});
