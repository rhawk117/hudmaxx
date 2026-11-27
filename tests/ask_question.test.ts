/**
 * Question header: rows are built by hand at 40 columns (at most 12 with the
 * border, each at most 36 wide, rows left out without data), then the
 * site is mounted through the kit and the engine node is asserted once, last.
 */
import { describe, expect, test } from 'claude-code/testing';
import type { FoundElement } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { RequestSample } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import {
    HEADER_COLUMNS,
    HEADER_MAX_ROWS,
    parseQuestions,
    questionHeaderRows,
} from '../src/surfaces/ask_question';
import type { AskView } from '../src/surfaces/ask_question';

const NOW = 100_000;
const BORDER_ROWS = 2;
const INNER = HEADER_COLUMNS - 4;

const RAW = [
    {
        header: 'Storage',
        question: 'Which storage should the cache use?',
        multiSelect: false,
        options: [
            {
                label: 'Redis (Recommended)',
                description:
                    'Shared across sessions and fast. But it costs an extra service to run.',
            },
            { label: 'Memory', description: 'Simple.' },
        ],
    },
    {
        header: 'Scope',
        question: 'Which scope applies?',
        multiSelect: false,
        options: [{ label: 'All', description: 'Everything.' }],
    },
];

const REQUEST: RequestSample = {
    at: NOW - 60_000,
    model: null,
    apiMs: 10,
    agentId: null,
    input: 0,
    cacheRead: 0,
    cacheWrite5m: 0,
    cacheWrite1h: 5_000,
    output: 0,
};

const VIEW: AskView = {
    questions: parseQuestions(RAW),
    active: null,
    asked: {
        count: 2,
        recent: [
            {
                key: 'k1',
                at: NOW - 3_600_000,
                question: 'Which storage should the cache use',
                options: ['Redis', 'Memory'],
                answer: 'Redis',
            },
        ],
    },
    turn: {
        ...defaults.turn,
        number: 12,
        startedAt: NOW - 42_000,
        isRunning: true,
    },
    step: { ...defaults.step, requests: [REQUEST] },
    agents: defaults.agents,
    config: DEFAULT_CONFIG,
    theme: resolveTheme(DEFAULT_CONFIG.theme),
    glyphs: DEFAULT_CONFIG.glyphs,
    now: NOW,
};

function lines(view: AskView, columns = HEADER_COLUMNS): string[] {
    return questionHeaderRows(view, columns).map((row) =>
        row.map((cell) => cell.text).join(''),
    );
}

describe('questionHeaderRows', () => {
    test('draws every row from real data within 12 rows and 36 columns', () => {
        const rows = lines(VIEW);
        expect(rows.length + BORDER_ROWS).toBeLessThanOrEqual(HEADER_MAX_ROWS);
        for (const row of rows) {
            expect(displayWidth(row)).toBeLessThanOrEqual(INNER);
        }
        expect(rows[0]).toBe('◆ decision 3 · 2 questions');
        for (const label of [
            'decides',
            'blocks',
            '★ pick',
            'trade',
            'history',
            'cache',
            'live',
        ]) {
            expect(rows.some((row) => row.startsWith(label))).toBe(true);
        }
        expect(rows.some((row) => row.includes('◇ warm 1:00'))).toBe(false);
        expect(rows.some((row) => row.includes('answer before it cools'))).toBe(
            true,
        );
    });

    test('names the active question and counts a past answer', () => {
        const rows = lines({ ...VIEW, active: 1 });
        expect(rows[0]).toBe('◆ decision 3 · question 2 of 2');
        expect(rows.find((row) => row.startsWith('live'))).toContain('Q1 ●');
        expect(rows.find((row) => row.startsWith('live'))).toContain('Q2 ○');
    });

    test('leaves out rows without data and shows a cold cache bare', () => {
        const bare: AskView = {
            ...VIEW,
            questions: parseQuestions([RAW[1]]),
            asked: { count: 0, recent: [] },
            turn: defaults.turn,
            step: {
                ...defaults.step,
                requests: [{ ...REQUEST, at: NOW - 7_200_000 }],
            },
        };
        const rows = lines(bare);
        for (const label of ['blocks', '★ pick', 'trade', 'history']) {
            expect(rows.some((row) => row.startsWith(label))).toBe(false);
        }
        expect(rows.find((row) => row.startsWith('cache'))).toContain('◇ cold');
        expect(rows.join('')).not.toContain('warm');
        expect(
            lines({ ...bare, step: defaults.step }).some((row) =>
                row.startsWith('cache'),
            ),
        ).toBe(false);
    });

    test('a wider window never widens a row and no question gives no rows', () => {
        for (const row of lines(VIEW, 200)) {
            expect(displayWidth(row)).toBeLessThanOrEqual(INNER);
        }
        expect(questionHeaderRows({ ...VIEW, questions: [] }, 40)).toEqual([]);
    });
});

function hasSizeOrPlace(node: FoundElement): boolean {
    if (node.type === 'engine') {
        return false;
    }
    const props: Record<string, unknown> = 'props' in node ? node.props : {};
    const banned = [
        'width',
        'height',
        'position',
        'top',
        'left',
        'right',
        'bottom',
    ];
    if (banned.some((prop) => props[prop] !== undefined)) {
        return true;
    }
    const kids = node.children as Array<FoundElement | string>;
    return kids.some((kid) => typeof kid !== 'string' && hasSizeOrPlace(kid));
}

describe('registerAskQuestion', () => {
    test('draws the header above the engine node, once and last', async ($, on) => {
        on('clock.now', () => ({ value: NOW }));
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'AskUserQuestion',
            requestId: 'q1',
            props: { tool: 'AskUserQuestion', questions: RAW },
            viewport: { columns: 40, rows: 30 },
        });
        expect(await m.keepsBeneath()).toBe(true);
        expect(
            await m.find({ type: 'Text', text: 'decision 1' }),
        ).toBeDefined();
        const root = (await m.drawn()) as unknown as FoundElement;
        const kids = root.children as FoundElement[];
        expect(kids).toHaveLength(2);
        expect(kids[0]?.props.borderStyle).toBe('round');
        expect(kids[1]?.type).toBe('engine');
        expect(hasSizeOrPlace(root)).toBe(false);
        await m.unmount();
    });
});
