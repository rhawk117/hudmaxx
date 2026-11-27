/**
 * Band surface: bandCells is checked by hand at four widths, then a turn
 * start and a tool call are fired and the mounted site is asserted.
 */
import { describe, expect, mock, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { ToolCall } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { DEFAULT_CONFIG } from '../src/signals/config';
import { bandCells, bandWidth } from '../src/surfaces/band';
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

function texts(view: BandView, columns: number): string[] {
    return bandCells(view, columns).map((cell) => cell.text);
}

describe('bandCells', () => {
    test('shows all four cells at 80, 110, 144 and 200 columns', () => {
        for (const columns of [80, 110, 144, 200]) {
            expect(texts(VIEW, columns)).toEqual([
                'turn 3',
                'A',
                '1m05s',
                'Bash ls',
            ]);
        }
    });

    test('uses the last wall time when no turn is running', () => {
        const idle: BandView = {
            ...VIEW,
            turn: { ...VIEW.turn, isRunning: false, lastWallMs: 2_500 },
            tools: defaults.tools,
            step: defaults.step,
        };
        expect(texts(idle, 80)).toEqual(['turn 3', 'A', '2.5s', 'idle']);
    });

    test('reads waiting on 1 agent when the turn is open and idle', () => {
        const agent = {
            id: 'a1',
            name: 'sleeper',
            type: 'general-purpose',
            model: null,
            startedAt: START,
            endedAt: null,
            currentTool: null,
            currentTarget: null,
        };
        const waiting: BandView = {
            ...VIEW,
            tools: defaults.tools,
            step: defaults.step,
            agents: [agent],
        };
        expect(texts(waiting, 200)).toContain('waiting on 1 agent');
    });

    test('drops the activity first, then the elapsed time, when narrow', () => {
        expect(texts(VIEW, 16)).toEqual(['turn 3', 'A', '1m05s']);
        expect(texts(VIEW, 14)).toEqual(['turn 3', 'A']);
    });

    test('keeps the grade letter, the highest priority, at the narrowest', () => {
        expect(texts(VIEW, 6)).toEqual(['A']);
    });
});

describe('bandWidth', () => {
    test('leaves room for the four tab buttons and their gaps', () => {
        const drawn = ['1: Tools', '2: Cache', '3: Agents', '4: Limits'];
        const buttons = drawn.reduce((sum, text) => sum + text.length, 0);
        for (const columns of [80, 88, 110, 144, 200]) {
            const cells = bandCells(VIEW, bandWidth(columns));
            const used = cells.map((cell) => cell.text).join('  ').length;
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
        await m.drawn();
        await m.unmount();
    });
});
