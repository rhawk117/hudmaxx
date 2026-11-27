/**
 * Band agent cells: none, one and five running agents at 80 and 200 columns.
 */
import { describe, expect, test } from 'claude-code/testing';

import { displayWidth } from '../src/render/width';
import { defaults } from '../src/adapter/state';
import type { AgentFacts } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { DEFAULT_CONFIG } from '../src/signals/config';
import { bandCells } from '../src/surfaces/band';
import type { BandView } from '../src/surfaces/band';

const BASE: BandView = {
    turn: { ...defaults.turn, number: 2 },
    step: defaults.step,
    tools: defaults.tools,
    measure: defaults.measure,
    agents: [],
    permission: defaults.permission,
    config: DEFAULT_CONFIG,
    theme: resolveTheme(DEFAULT_CONFIG.theme),
    glyphs: DEFAULT_CONFIG.glyphs,
    now: 10_000,
};

function agent(index: number, patch: Partial<AgentFacts> = {}): AgentFacts {
    return {
        id: `a${String(index)}`,
        name: `a${String(index)}`,
        type: 'Explore',
        model: null,
        startedAt: index,
        endedAt: null,
        currentTool: 'Read',
        currentTarget: 'src/x.ts',
        ...patch,
    };
}

function texts(agents: AgentFacts[], columns: number): string[] {
    return bandCells({ ...BASE, agents }, columns).map((cell) => cell.text);
}

function isSummary(text: string): boolean {
    return text.startsWith('◆ ') || /^\+\d/.test(text);
}

function summaries(cells: string[]): string[] {
    return cells.filter((text) => isSummary(text));
}

describe('band agent cells', () => {
    test('shows none when no agent runs', () => {
        const ended = agent(1, { endedAt: 5 });
        for (const columns of [80, 200]) {
            const cells = texts([ended], columns);
            expect(summaries(cells)).toEqual([]);
            expect(cells.slice(0, 5)).toEqual([
                '▸ turn 2',
                ' · ',
                '0:00',
                ' · ',
                'now idle',
            ]);
        }
    });

    test('shows one running agent with its action', () => {
        for (const columns of [80, 200]) {
            expect(summaries(texts([agent(1)], columns))).toEqual([
                '◆ a1 ▤ src/x.ts',
            ]);
        }
    });

    test('shows three newest and a dim +2 for five', () => {
        const five = [1, 2, 3, 4, 5].map((index) => agent(index));
        const cells = bandCells({ ...BASE, agents: five }, 200).filter((cell) =>
            isSummary(cell.text),
        );
        expect(cells.map((cell) => cell.text)).toEqual([
            '◆ a5 ▤ src/x.ts',
            '◆ a4 ▤ src/x.ts',
            '◆ a3 ▤ src/x.ts',
            '+2',
        ]);
        expect(cells.at(-1)?.role).toBe('dim');
        expect(cells.at(0)?.role).toBe('agentExplore');
    });

    test('shows a finished agent of this turn in the done form', () => {
        const turn = { ...BASE.turn, startedAt: 1, isRunning: true };
        const done = agent(1, { endedAt: 5, currentTool: null });
        const cells = bandCells({ ...BASE, turn, agents: [done] }, 200);
        expect(summaries(cells.map((cell) => cell.text))).toEqual([
            '◆ a1 done',
        ]);
    });

    test('drops agents first when narrow, newest last', () => {
        const five = [1, 2, 3, 4, 5].map((index) => agent(index));
        const narrow = texts(five, 60);
        expect(narrow.slice(0, 3)).toEqual(['▸ turn 2', ' · ', '0:00']);
        expect(summaries(narrow)).toEqual(['◆ a5 ▤ src/x.ts']);
        const narrower = texts(five, 55);
        expect(narrower.slice(0, 3)).toEqual(['▸ turn 2', ' · ', '0:00']);
        expect(summaries(narrower)).toEqual([]);
    });

    test('truncates the target to 24 columns', () => {
        const long = agent(1, { currentTarget: 'x'.repeat(40) });
        const text = summaries(texts([long], 200)).at(0) ?? '';
        expect(displayWidth(text)).toBe('◆ a1 ▤ '.length + 24);
        expect(text).toEndWith('…');
    });
});
