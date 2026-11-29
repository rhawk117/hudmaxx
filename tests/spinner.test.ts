/**
 * Spinner surface: the one-row spinner: word per mode, figures, agents newest first and
 * dropped from the right, widths at four window sizes, and the site mounted
 * through the kit.
 */
import { describe, expect, mock, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { AgentFacts } from '../src/adapter/state';
import { formatElapsed } from '../src/render/format';
import { displayWidth } from '../src/render/width';
import { spinnerSpans, spinnerWord } from '../src/surfaces/spinner';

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

const BASE = {
    glyphs: 'unicode',
    elapsedMs: 42000,
    outputTokens: 8800,
    frame: 0,
} as const;

function rowText(spans: ReadonlyArray<{ text: string }>): string {
    return spans.map((span) => span.text).join('');
}

describe('spinnerWord', () => {
    test('names each mode in plain words and falls back to working', () => {
        const modes = [
            'requesting',
            'thinking',
            'responding',
            'tool-input',
            'tool-use',
            'mystery',
        ];
        expect(modes.map((mode) => spinnerWord(mode))).toEqual([
            'sending',
            'thinking',
            'writing',
            'preparing a tool',
            'running a tool',
            'working',
        ]);
    });
});

describe('spinnerSpans', () => {
    test('puts mark, word, figures and agents on one row', () => {
        const spans = spinnerSpans({
            ...BASE,
            mode: 'thinking',
            agents: AGENTS,
            columns: 200,
        });
        const text = rowText(spans);
        expect(text).toContain('✦ thinking');
        expect(text).toContain('0:42');
        expect(text).toContain('↓ 8.8k');
        expect(text.indexOf('agent new')).toBeLessThan(
            text.indexOf('agent old'),
        );
        expect(text).not.toContain('agent done');
        expect(text).not.toContain('\n');
    });

    test('draws working for an unknown mode', () => {
        const spans = spinnerSpans({
            ...BASE,
            mode: 'mystery',
            agents: [],
            columns: 80,
        });
        expect(rowText(spans)).toContain('✦ working');
    });

    test('drops agents from the right as the width shrinks', () => {
        const at200 = spinnerSpans({
            ...BASE,
            mode: 'tool-use',
            agents: AGENTS,
            columns: 200,
        });
        const at110 = spinnerSpans({
            ...BASE,
            mode: 'tool-use',
            agents: AGENTS,
            columns: 110,
        });
        expect(at110.length).toBeLessThan(at200.length);
        expect(at110[4]?.text).toBe(at200[4]?.text);
    });

    for (const columns of WIDTHS) {
        test(`the whole row fits at ${String(columns)} columns`, () => {
            const spans = spinnerSpans({
                ...BASE,
                glyphs: 'nerd',
                mode: 'tool-input',
                agents: AGENTS,
                columns,
            });
            expect(displayWidth(rowText(spans))).toBeLessThanOrEqual(columns);
        });
    }
});

describe('spinnerSpans animation', () => {
    const thinkingBase = {
        ...BASE,
        mode: 'thinking',
        agents: [],
        columns: 110,
    };

    test('twinkles the mark and sweeps the word while thinking', () => {
        const marks = [0, 1, 2, 3].map((frame) => {
            const spans = spinnerSpans({ ...thinkingBase, frame });
            return spans[0]?.text.trim();
        });
        expect(marks).toEqual(['✦', '✧', '⋆', '✧']);
        const roles = (frame: number): string =>
            spinnerSpans({ ...thinkingBase, frame })
                .slice(2, 10)
                .map((span) => span.role)
                .join();
        expect(roles(0)).not.toBe(roles(4));
        expect(rowText(spinnerSpans({ ...thinkingBase, frame: 5 }))).toContain(
            'thinking',
        );
    });

    test('keeps the mark and word still in other modes', () => {
        const a = spinnerSpans({
            ...BASE,
            mode: 'tool-use',
            agents: [],
            columns: 110,
            frame: 0,
        });
        const b = spinnerSpans({
            ...BASE,
            mode: 'tool-use',
            agents: [],
            columns: 110,
            frame: 7,
        });
        expect(b).toEqual(a);
    });

    test('prints elapsed time as m:ss', () => {
        expect(formatElapsed(23000)).toBe('0:23');
        expect(formatElapsed(605000)).toBe('10:05');
        expect(formatElapsed(-500)).toBe('0:00');
    });
});

describe('registerSpinner', () => {
    test('shows token figure 0 with no turn start though the session total is above zero', async ($, on) => {
        mock.clock(on);
        on('state.get', (_api, e) => {
            const key = (e as unknown as { key: string }).key;
            const held: Record<string, unknown> = {
                ...defaults,
                step: {
                    ...defaults.step,
                    requests: [
                        {
                            ...defaults.step.totals,
                            at: 5000,
                            model: null,
                            apiMs: 100,
                            agentId: null,
                            output: 8800,
                        },
                    ],
                },
            };
            const value = held[key];
            return { value: { value, version: 1 } };
        });
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'Spinner',
            requestId: 'spinner-no-turn',
            props: {
                word: 'Sauteing',
                message: null,
                suffix: '…',
                mode: 'tool-use',
            },
            viewport: { columns: 110, rows: 20 },
        });
        await m.drawn();
        expect(
            await m.find({ type: 'Text', text: /running a tool/ }),
        ).toBeDefined();
        expect(await m.find({ type: 'Text', text: /↓/ })).toBeUndefined();
        expect(await m.find({ type: 'Text', text: /8\.8k/ })).toBeUndefined();
        await m.unmount();
    });

    test('draws the row without the engine', async ($, on) => {
        mock.clock(on);
        on('state.get', (_api, e) => {
            const key = (e as unknown as { key: string }).key;
            const held: Record<string, unknown> = {
                ...defaults,
                agents: [agent('a1', 1000, null)],
            };
            const value = held[key];
            return { value: { value, version: 1 } };
        });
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
        expect(
            await m.find({ type: 'Text', text: /Sauteing/ }),
        ).toBeUndefined();
        expect(
            await m.find({ type: 'Text', text: /running a tool/ }),
        ).toBeDefined();
        expect(await m.find({ type: 'Text', text: /✦/ })).toBeDefined();
        await m.unmount();
    });
});
