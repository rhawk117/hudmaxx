/**
 * Band surface: bandCells is checked at four widths and at the narrow
 * drops, then a turn start and a tool call are fired and the mounted site
 * is asserted.
 */
import { describe, expect, mock, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { AgentFacts, ToolCall } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import { bandCells } from '../src/surfaces/band';
import { bandWidth } from '../src/surfaces/box_top';
import type { BandView } from '../src/surfaces/band';

const START = 1_000;
const NOW = 66_000;

const RUNNING: ToolCall = {
    id: 'u1',
    at: START,
    turn: 3,
    agentId: null,
    tool: 'Bash',
    target: 'ls',
    result: '',
    durationMs: null,
    status: 'running',
    error: null,
    sinceTurnMs: null,
    fingerprint: '',
};

const VIEW: BandView = {
    turn: {
        ...defaults.turn,
        number: 3,
        startedAt: START,
        isRunning: true,
    },
    step: { ...defaults.step, phase: 'tool' },
    tools: { ...defaults.tools, feed: [RUNNING] },
    measure: defaults.measure,
    agents: defaults.agents,
    permission: defaults.permission,
    config: DEFAULT_CONFIG,
    theme: resolveTheme(DEFAULT_CONFIG.theme),
    glyphs: DEFAULT_CONFIG.glyphs,
    now: NOW,
};

const AGENT: AgentFacts = {
    id: 'a1',
    name: 'engineer',
    type: 'general-purpose',
    model: null,
    startedAt: START,
    endedAt: null,
    currentTool: 'Edit',
    currentTarget: 'timer.ts',
};

const DONE: AgentFacts = {
    ...AGENT,
    id: 'a2',
    name: 'scout',
    endedAt: START + 5_000,
    currentTool: null,
    currentTarget: null,
};

const WITH_AGENTS: BandView = { ...VIEW, agents: [AGENT, DONE] };

function texts(view: BandView, columns: number): string[] {
    return bandCells(view, columns).map((cell) => cell.text);
}

function line(view: BandView, columns: number): string {
    return texts(view, columns).join('');
}

describe('bandCells', () => {
    test('reads the new layout with the badge at the right edge', () => {
        for (const columns of [110, 144, 200]) {
            const row = line(WITH_AGENTS, columns);
            expect(displayWidth(row)).toBe(columns);
            expect(row).toStartWith(
                '▸ turn 3 · 1:05 · now ▶ Bash ls   main ◐ 1m05s · ◆ engineer ✎ timer.ts · ◆ scout done',
            );
            expect(row).toEndWith('health [A]');
        }
    });

    test('draws the grade letter as its own cell on the grade colour', () => {
        const badge = bandCells(VIEW, 80).find((cell) => cell.text === 'A');
        expect(badge?.role).toBe('gradeA');
    });

    test('uses the last wall time when no turn is running', () => {
        const idle: BandView = {
            ...VIEW,
            turn: { ...VIEW.turn, isRunning: false, lastWallMs: 2_500 },
            tools: defaults.tools,
            step: defaults.step,
        };
        expect(line(idle, 80)).toStartWith('▸ turn 3 · 0:02 · now idle');
    });

    test('reads waiting on 1 agent when the turn is open and idle', () => {
        const waiting: BandView = {
            ...VIEW,
            tools: defaults.tools,
            step: defaults.step,
            agents: [AGENT],
        };
        expect(line(waiting, 200)).toContain('now waiting on 1 agent');
    });

    test('drops the agent summaries first, then the activity', () => {
        const withoutAgents = '▸ turn 3 · 1:05 · now ▶ Bash ls';
        expect(line(WITH_AGENTS, 62)).toStartWith(withoutAgents);
        expect(line(WITH_AGENTS, 62)).not.toContain('engineer');
        expect(line(WITH_AGENTS, 62)).toEndWith('health [A]');
        expect(line(WITH_AGENTS, 38)).toStartWith('▸ turn 3 · 1:05');
        expect(line(WITH_AGENTS, 38)).not.toContain('now');
    });

    test('shortens a long target before dropping anything else', () => {
        const long: ToolCall = { ...RUNNING, target: 'x'.repeat(60) };
        const view: BandView = {
            ...VIEW,
            tools: { ...defaults.tools, feed: [long] },
        };
        const row = line(view, 60);
        expect(row).toContain('now ▶ Bash xxxxxxxxxxxxxxx…');
        expect(row).toStartWith('▸ turn 3 · 1:05 · ');
        expect(row).toEndWith('health [A]');
    });

    test('keeps the turn, the time and the badge at 80 columns', () => {
        const row = line(WITH_AGENTS, 80);
        expect(row).toContain('turn 3');
        expect(row).toContain('1:05');
        expect(row).toContain('health [A]');
    });
});

describe('bandWidth', () => {
    test('leaves room for the four tab buttons and their gaps', () => {
        const drawn = ['1: Tools', '2: Cache', '3: Agents', '4: Limits'];
        const buttons = drawn.reduce((sum, text) => sum + text.length, 0);
        for (const columns of [80, 88, 110, 144, 200]) {
            const used = displayWidth(line(WITH_AGENTS, bandWidth(columns)));
            expect(used + buttons + 4 * 2).toBeLessThanOrEqual(columns);
        }
        expect(bandWidth(88)).toBe(88 - buttons - 8);
    });
});

describe('registerBand', () => {
    test('draws the turn, the elapsed time and the activity', async ($, on) => {
        mock.clock(on);
        on('turn.start', () => ({ turnId: 't1' }));
        on('tool.call', () => ({ result: 'ok' }));
        await $.turn.start({ text: 'hi', turnId: 't1' });
        await $.tool.call({ tool: 'Bash', command: 'ls' });
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'AbovePrompt',
            requestId: 'hudmaxx',
            props: {
                hasSurvey: false,
                isCollapsed: false,
                isWorking: true,
                maxRows: 15,
                bodyColumns: 100,
                scroll: { offset: 0, bodyRows: 15 },
                view: {},
            },
            viewport: { columns: 120, rows: 30 },
        });
        expect(m.find({ type: 'Text', text: 'turn 1' })).toBeDefined();
        expect(m.find({ type: 'Text', text: 'ctx ' })).toBeDefined();
        await m.drawn();
        await m.unmount();
    });
});
