/**
 * Band health cell: views are built by hand for an A, a C from a recent
 * cache miss, a D from a loop and an F from context. Each case checks the
 * letter, its color role and the reason beside it.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { RequestSample } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { DEFAULT_CONFIG } from '../src/signals/config';
import { bandCells, healthInput } from '../src/surfaces/band';
import type { BandView } from '../src/surfaces/band';

const NOW = 100_000;
const COLUMNS = 200;

const BASE: BandView = {
    turn: { ...defaults.turn, number: 2 },
    step: defaults.step,
    tools: defaults.tools,
    measure: { ...defaults.measure, contextPercent: 10 },
    agents: defaults.agents,
    permission: defaults.permission,
    config: DEFAULT_CONFIG,
    theme: resolveTheme(DEFAULT_CONFIG.theme),
    glyphs: DEFAULT_CONFIG.glyphs,
    now: NOW,
};

function request(at: number, cacheRead: number): RequestSample {
    return {
        at,
        model: 'm',
        apiMs: 1,
        agentId: null,
        input: 10,
        cacheRead,
        cacheWrite5m: cacheRead === 0 ? 500 : 0,
        cacheWrite1h: 0,
        output: 10,
    };
}

function gradeCells(view: BandView): Array<{ text: string; role: string }> {
    const cells = bandCells(view, COLUMNS);
    const at = cells.findIndex((cell) => cell.text === 'health [');
    return cells
        .slice(at + 1)
        .filter((cell) => cell.priority >= 5 && cell.text !== ']')
        .map((cell) => ({ text: cell.text.trim(), role: cell.role }));
}

describe('band health cell', () => {
    test('grade A shows the letter alone', () => {
        expect(gradeCells(BASE)).toEqual([{ text: 'A', role: 'gradeA' }]);
    });

    test('a recent cache miss grades C with its reason', () => {
        const requests = [
            request(NOW - 30_000, 5000),
            request(NOW - 20_000, 0),
            request(NOW - 10_000, 5000),
        ];
        const view: BandView = { ...BASE, step: { ...BASE.step, requests } };
        const window = String(DEFAULT_CONFIG.thresholds.cacheMissWindow);
        expect(healthInput(view).missesInWindow).toBe(1);
        expect(gradeCells(view)).toEqual([
            { text: 'C', role: 'gradeC' },
            { text: `cache miss in the last ${window} requests`, role: 'dim' },
        ]);
    });

    test('a repeated tool grades D with its reason', () => {
        const count = DEFAULT_CONFIG.thresholds.loopRepeatCount;
        const tools = { ...BASE.tools, loop: { tool: 'Bash', count } };
        expect(gradeCells({ ...BASE, tools })).toEqual([
            { text: 'D', role: 'gradeD' },
            { text: `Bash repeated ${String(count)} times`, role: 'dim' },
        ]);
    });

    test('a full context grades F with its reason', () => {
        const measure = { ...BASE.measure, contextPercent: 99 };
        expect(gradeCells({ ...BASE, measure })).toEqual([
            { text: 'F', role: 'gradeF' },
            { text: 'context 99% full', role: 'dim' },
        ]);
    });

    test('the badge sits at the right edge after the health label', () => {
        const row = bandCells(BASE, COLUMNS)
            .map((cell) => cell.text)
            .join('');
        expect(row).toStartWith('▸ turn 2 · 0:00');
        expect(row).toEndWith('health [A]');
    });
});
