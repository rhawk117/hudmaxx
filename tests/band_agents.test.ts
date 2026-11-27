/**
 * Band agent cells: none, one and five running agents at 80 and 200 columns.
 */
import { describe, expect, test } from 'claude-code/testing';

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

describe('band agent cells', () => {
    test('shows none when no agent runs', () => {
        const ended = agent(1, { endedAt: 5 });
        for (const columns of [80, 200]) {
            expect(texts([ended], columns)).toEqual([
                'turn 2',
                'A',
                '0ms',
                'idle',
            ]);
        }
    });

    test('shows one running agent with its action', () => {
        for (const columns of [80, 200]) {
            expect(texts([agent(1)], columns).at(-1)).toBe('a1: Read src/x.ts');
        }
    });

    test('shows three newest and a dim +2 for five', () => {
        const five = [1, 2, 3, 4, 5].map((index) => agent(index));
        const cells = bandCells({ ...BASE, agents: five }, 200);
        expect(cells.slice(-4).map((cell) => cell.text)).toEqual([
            'a5: Read src/x.ts',
            'a4: Read src/x.ts',
            'a3: Read src/x.ts',
            '+2',
        ]);
        expect(cells.at(-1)?.role).toBe('dim');
        expect(cells.at(-4)?.role).toBe('agentExplore');
    });

    test('drops agents first when narrow, newest last', () => {
        const five = [1, 2, 3, 4, 5].map((index) => agent(index));
        const narrow = texts(five, 55);
        expect(narrow.slice(0, 3)).toEqual(['turn 2', 'A', '0ms']);
        expect(narrow).toContain('a5: Read src/x.ts');
        expect(narrow).not.toContain('a3: Read src/x.ts');
        expect(narrow).not.toContain('+2');
    });

    test('truncates the target to 24 columns', () => {
        const long = agent(1, { currentTarget: 'x'.repeat(40) });
        const text = texts([long], 200).at(-1) ?? '';
        expect(text.length).toBe('a1: Read '.length + 24);
    });
});
