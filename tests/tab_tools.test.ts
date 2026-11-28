/**
 * Tools tab header at 71 and 156 columns: one group per tool, most used
 * first, dashes for missing durations, wrapping without cutting a group.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { ToolCall } from '../src/adapter/state';
import { statusGlyph } from '../src/palette/glyphs';
import { resolveTheme } from '../src/palette/themes';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { PaneView } from '../src/surfaces/pane/view';
import { toolsHeader, toolsTab } from '../src/surfaces/pane/tab_tools';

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
        sinceTurnMs: null,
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
        glyphs: 'unicode',
        now: 0,
    };
}

function lines(view: PaneView, columns: number): string[] {
    return toolsHeader(view, columns).map((row) =>
        row.map((cell) => cell.text).join(''),
    );
}

const FEED = [
    call('Grep', 'ok', 9),
    call('Grep', 'ok', 20),
    call('Read', 'ok', 10),
    call('Read', 'ok', 12),
    call('Read', 'ok', 14),
    call('Bash', 'failed', 2100),
    call('Bash', 'running', null),
];

describe('toolsHeader', () => {
    test('draws the failed mark of the configured glyph set', () => {
        const nerd = lines({ ...viewWith(FEED), glyphs: 'nerd' }, 156)[0] ?? '';
        const plain =
            lines({ ...viewWith(FEED), glyphs: 'unicode' }, 156)[0] ?? '';
        expect(nerd).toContain(`1 ${statusGlyph('failed', 'nerd')}`);
        expect(plain).toContain(`1 ${statusGlyph('failed', 'unicode')}`);
        expect(nerd).not.toBe(plain);
    });

    test('one counts row with state, total and the timing tail', () => {
        const rows = lines(viewWith(FEED), 156);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toContain(
            '⌕ Grep 2   ≡ Read 3   >_ Bash 2 (1 ✕, 1 running)',
        );
        expect(rows[0]).toContain('7 calls');
        expect(rows[0]).toMatch(/p50 \d+ms {2}max 2\.1s {2}errors 1\/7$/u);
    });

    test('the tail ends at the last column', () => {
        for (const columns of [80, 110, 144, 200]) {
            const row = lines(viewWith(FEED), columns)[0] ?? '';
            expect(displayWidth(row)).toBe(columns);
        }
    });

    test('p50 and max skip running calls; none finished shows errors only', () => {
        const row = lines(viewWith([call('Bash', 'running', null)]), 100)[0];
        expect(row).toContain('errors 0/1');
        expect(row).not.toContain('p50');
        expect(row).toContain('1 call');
        expect(row).not.toContain('1 calls');
    });

    test('a narrow width drops cells and keeps the tail', () => {
        const row = lines(viewWith(FEED), 50)[0] ?? '';
        expect(displayWidth(row)).toBeLessThanOrEqual(50);
        expect(row).toContain('errors 1/7');
        expect(row).toContain('Read');
    });

    test('no calls says so in one dim row', () => {
        expect(lines(viewWith([]), 71)).toEqual(['no tool calls yet']);
        expect(toolsHeader(viewWith([]), 71)[0]?.[0]?.role).toBe('dim');
    });
});

describe('toolsTab', () => {
    test('builds the header rows', () => {
        const view = viewWith(FEED);
        const header = toolsHeader(view, 71);
        expect(toolsTab(view, 71, 20).slice(0, header.length)).toEqual(header);
    });
});
