/**
 * Agents tab at 71 and 156 columns: one row per agent, running first then
 * newest first, missing facts dropped, elapsed to now or to the end.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { AgentFacts } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { PaneView } from '../src/surfaces/pane/view';
import { agentsRows } from '../src/surfaces/pane/tab_agents';

const WIDTHS = [71, 156];

function agent(id: string, patch: Partial<AgentFacts>): AgentFacts {
    return {
        id,
        name: id,
        type: 'Explore',
        model: 'haiku',
        startedAt: 0,
        endedAt: null,
        currentTool: null,
        currentTarget: null,
        ...patch,
    };
}

function viewWith(agents: AgentFacts[], now = 10_000): PaneView {
    return {
        tools: defaults.tools,
        step: defaults.step,
        agents,
        measure: defaults.measure,
        pane: defaults.pane,
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: DEFAULT_CONFIG.glyphs,
        now,
    };
}

function lines(view: PaneView, columns: number, maxRows = 20): string[] {
    return agentsRows(view, columns, maxRows).map((row) =>
        row.map((cell) => cell.text).join(''),
    );
}

describe('agentsRows', () => {
    test('no agents gives one dim row', () => {
        for (const columns of WIDTHS) {
            const rows = agentsRows(viewWith([]), columns, 10);
            expect(rows).toHaveLength(1);
            expect(rows[0]?.[0]?.role).toBe('dim');
        }
    });

    test('a running agent shows type, model, action and elapsed', () => {
        const view = viewWith([
            agent('scout', {
                currentTool: 'Bash',
                currentTarget: 'ls',
                startedAt: 4000,
            }),
        ]);
        const text = lines(view, 156).join('\n');
        expect(text).toContain('scout');
        expect(text).toContain('Explore');
        expect(text).toContain('haiku');
        expect(text).toContain('Bash ls');
        expect(text).toContain('6.0s');
    });

    test('an ended agent reads done and stops at endedAt', () => {
        const view = viewWith([agent('a', { startedAt: 0, endedAt: 2000 })]);
        const text = lines(view, 156).join('\n');
        expect(text).toContain('done');
        expect(text).toContain('2.0s');
    });

    test('an idle running agent reads idle', () => {
        const text = lines(viewWith([agent('a', {})]), 156).join('\n');
        expect(text).toContain('idle');
    });

    test('running agents come first, then newest first', () => {
        const view = viewWith([
            agent('old-done', { startedAt: 3, endedAt: 4 }),
            agent('old-run', { startedAt: 1 }),
            agent('new-run', { startedAt: 2 }),
            agent('new-done', { startedAt: 5, endedAt: 6 }),
        ]);
        const names = lines(view, 156).map((line) => line.split(' ')[1]);
        expect(names).toEqual(['new-run', 'old-run', 'new-done', 'old-done']);
    });

    test('a missing model drops its cell without printing null', () => {
        const text = lines(viewWith([agent('a', { model: null })]), 156).join(
            '\n',
        );
        expect(text).not.toMatch(/null|undefined|NaN/);
    });

    test('rows never exceed the width and maxRows caps the list', () => {
        const many = Array.from({ length: 6 }, (_, index) =>
            agent(`agent-${String(index)}`, {
                currentTool: 'Read',
                currentTarget: '/a/very/long/path/to/some/file.ts',
            }),
        );
        for (const columns of WIDTHS) {
            const out = lines(viewWith(many), columns, 3);
            expect(out).toHaveLength(3);
            for (const line of out) {
                expect(displayWidth(line)).toBeLessThanOrEqual(columns);
            }
        }
    });
});
