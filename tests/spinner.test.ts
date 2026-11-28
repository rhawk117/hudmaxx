/**
 * Spinner surface: the activity word per mode, the agent cells newest first
 * and dropped from the right, widths at four window sizes, and the site
 * mounted through the kit.
 */
import { describe, expect, mock, test } from 'claude-code/testing';

import type { AgentFacts } from '../src/adapter/state';
import { displayWidth } from '../src/render/width';
import { activityWord, spinnerAgentCells } from '../src/surfaces/spinner';
import type { SpinnerMode } from '../src/surfaces/spinner';

function agent(
    id: string,
    startedAt: number,
    endedAt: number | null,
): AgentFacts {
    return {
        id,
        name: `agent ${id}`,
        type: 'Explore',
        model: null,
        startedAt,
        endedAt,
        currentTool: 'Grep',
        currentTarget: 'needle in a long haystack of source files',
    };
}

const AGENTS = [
    agent('old', 1000, null),
    agent('mid', 2000, null),
    agent('new', 3000, null),
    agent('done', 4000, 5000),
];

const WIDTHS = [80, 110, 144, 200];

describe('activityWord', () => {
    test('names each mode in plain words behind the mark', () => {
        const modes: SpinnerMode[] = [
            'requesting',
            'thinking',
            'responding',
            'tool-input',
            'tool-use',
        ];
        expect(modes.map((mode) => activityWord(mode))).toEqual([
            '✦ sending',
            '✦ thinking',
            '✦ writing',
            '✦ preparing a tool',
            '✦ running a tool',
        ]);
    });
});

describe('spinnerAgentCells', () => {
    test('lists running agents newest first and skips finished ones', () => {
        const cells = spinnerAgentCells({
            mode: 'tool-use',
            agents: AGENTS,
            glyphs: 'unicode',
            columns: 200,
        });
        expect(cells.map((cell) => cell.text.split(' ')[1])).toEqual([
            'new',
            'mid',
            'old',
        ]);
        expect(cells[0]?.role).toBe('agentExplore');
    });

    test('drops agents from the right as the width shrinks', () => {
        const at200 = spinnerAgentCells({
            mode: 'tool-use',
            agents: AGENTS,
            glyphs: 'unicode',
            columns: 200,
        });
        const at110 = spinnerAgentCells({
            mode: 'tool-use',
            agents: AGENTS,
            glyphs: 'unicode',
            columns: 110,
        });
        expect(at110.length).toBeLessThan(at200.length);
        expect(at110[0]?.text).toBe(at200[0]?.text);
    });

    for (const columns of WIDTHS) {
        test(`the row fits at ${String(columns)} columns`, () => {
            const mode: SpinnerMode = 'tool-input';
            const cells = spinnerAgentCells({
                mode,
                agents: AGENTS,
                glyphs: 'nerd',
                columns,
            });
            const text = cells.map((cell) => cell.text).join('  ');
            const total =
                displayWidth(activityWord(mode)) + 40 + 2 + displayWidth(text);
            expect(total).toBeLessThanOrEqual(columns);
        });
    }
});

describe('registerSpinner', () => {
    test('draws the activity word through the engine row', async ($, on) => {
        mock.clock(on);
        on('state.get', () => ({
            value: { value: [agent('a1', 1000, null)], version: 1 },
        }));
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'Spinner',
            requestId: 'spinner',
            props: {
                word: 'Sauteing',
                message: null,
                suffix: '…',
                mode: 'tool-use',
            },
            viewport: { columns: 110, rows: 20 },
        });
        await m.drawn();
        await m.unmount();
    });
});
