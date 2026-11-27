/**
 * Question header: rows are built by hand against the engine's budget (12 rows
 * with the border, counted at 40 columns as floor(width / 40) + 1 per Text,
 * rows left out without data), then the site is mounted through the kit and
 * the engine node is asserted once, last. A mounted probe found that count:
 * with eight short rows in a bordered box, a Text of 79 columns passed and one
 * of 80 was refused as "more than 12 rows around the dialog".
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
const TEXT_ROWS = HEADER_MAX_ROWS - BORDER_ROWS;
const LONG_TEXT =
    'Which of the many storage engines should the shared cache layer use for every session this project starts in the future?';
const LONG_DESCRIPTION =
    'Shared across sessions and very fast for reads in every region we run. But it costs an extra managed service to run and to patch every month.';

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

function counted(rows: string[]): number {
    return rows.reduce(
        (sum, row) => sum + Math.floor(displayWidth(row) / HEADER_COLUMNS) + 1,
        0,
    );
}

function rawQuestion(text: string, description: string): unknown {
    return {
        header: 'Storage',
        question: text,
        multiSelect: false,
        options: [
            { label: 'Redis (Recommended)', description },
            { label: 'Memory', description: 'Simple.' },
        ],
    };
}

describe('questionHeaderRows', () => {
    test('draws every row with data within the counted budget', () => {
        const rows = lines(VIEW);
        expect(counted(rows)).toBeLessThanOrEqual(TEXT_ROWS);
        expect(rows[0]).toBe('◆ decision 3 · 2 questions');
        for (const label of [
            'decides',
            'blocks',
            '★ pick',
            'trade',
            'history',
            'cache',
        ]) {
            expect(rows.some((row) => row.startsWith(label))).toBe(true);
        }
        expect(rows.some((row) => row.startsWith('live'))).toBe(false);
    });

    test('puts the cache hint on the cache row, never on its own', () => {
        const rows = lines(VIEW);
        const cache = rows.find((row) => row.startsWith('cache')) ?? '';
        expect(cache).toMatch(/◇ warm \d+:\d\d · answer before it cools$/u);
        expect(
            rows.filter((row) => row.includes('answer before')),
        ).toHaveLength(1);
    });

    test('drops the hint and keeps the countdown when the rows run out', () => {
        const crowded = lines({
            ...VIEW,
            active: 0,
            asked: {
                count: 2,
                recent: [
                    {
                        key: 'k2',
                        at: NOW - 3_600_000,
                        question: LONG_TEXT,
                        options: ['Redis', 'Memory'],
                        answer: 'Redis',
                    },
                ],
            },
            questions: parseQuestions([
                rawQuestion(LONG_TEXT, LONG_DESCRIPTION),
                RAW[1],
                RAW[1],
                RAW[1],
            ]),
        });
        expect(counted(crowded)).toBeLessThanOrEqual(TEXT_ROWS);
        const cache = crowded.find((row) => row.startsWith('cache')) ?? '';
        expect(cache).toMatch(/◇ warm \d+:\d\d$/u);
        expect(crowded.join('')).not.toContain('answer before');
        expect(crowded.some((row) => row.startsWith('live'))).toBe(true);
    });

    test('names the active question and counts a past answer', () => {
        const rows = lines({ ...VIEW, active: 1 });
        expect(rows[0]).toBe('◆ decision 3 · question 2 of 2');
        expect(rows.find((row) => row.startsWith('live'))).toContain('Q1 ●');
        expect(rows.find((row) => row.startsWith('live'))).toContain('Q2 ○');
    });

    test('titles one question as 1 question', () => {
        const one = lines({ ...VIEW, questions: parseQuestions([RAW[1]]) });
        expect(one[0]).toBe('◆ decision 3 · 1 question');
    });

    test('a long question runs to two counted rows, uncut at 36', () => {
        const long: AskView = {
            ...VIEW,
            questions: parseQuestions([
                rawQuestion(LONG_TEXT.slice(0, 60), LONG_DESCRIPTION),
            ]),
        };
        const rows = lines(long, 144);
        const decides = rows.find((row) => row.startsWith('decides')) ?? '';
        expect(decides).toContain(`Storage: ${LONG_TEXT.slice(0, 60)}`);
        expect(displayWidth(decides)).toBeGreaterThan(HEADER_COLUMNS - 4);
        expect(displayWidth(decides)).toBeLessThan(2 * HEADER_COLUMNS);
        expect(counted(rows)).toBeLessThanOrEqual(TEXT_ROWS);
    });

    test('a very long question is cut to two counted rows', () => {
        const rows = lines({
            ...VIEW,
            questions: parseQuestions([
                rawQuestion(LONG_TEXT, LONG_DESCRIPTION),
            ]),
        });
        const decides = rows.find((row) => row.startsWith('decides')) ?? '';
        expect(displayWidth(decides)).toBeLessThan(2 * HEADER_COLUMNS);
        expect(decides.endsWith('…')).toBe(true);
        expect(counted(rows)).toBeLessThanOrEqual(TEXT_ROWS);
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
        for (const label of ['blocks', '★ pick', 'trade', 'history', 'live']) {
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

    test('no question gives no rows', () => {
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

    test('validates with a long question, a long description, four questions', async ($, on) => {
        on('clock.now', () => ({ value: NOW }));
        const questions = [
            rawQuestion(LONG_TEXT, LONG_DESCRIPTION),
            RAW[1],
            RAW[1],
            RAW[1],
        ];
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'AskUserQuestion',
            requestId: 'q2',
            props: { tool: 'AskUserQuestion', questions },
            viewport: { columns: 144, rows: 40 },
        });
        expect(await m.keepsBeneath()).toBe(true);
        const root = (await m.drawn()) as unknown as FoundElement;
        expect(hasSizeOrPlace(root)).toBe(false);
        await m.unmount();
    });
});
