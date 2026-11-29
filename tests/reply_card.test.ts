/**
 * Reply card surface: header cells by hand at four widths, the stats lookup,
 * then the site mounted through the kit with state stubbed by key.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine, FoundElement } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { ReplyStats } from '../src/adapter/state';
import { displayWidth } from '../src/render/width';
import {
    findReplyStats,
    replyHeaderCells,
    replyHeaderRow,
} from '../src/surfaces/reply_card';
import { replyFooterCells } from '../src/surfaces/reply_footer';
import type { ReplyView } from '../src/surfaces/reply_card';

const STATS: ReplyStats = {
    key: '2:0',
    turn: 2,
    model: 'claude-opus-4',
    effort: 'high',
    isThinking: true,
    usage: defaults.step.totals,
    apiMs: 4_200,
    agentId: null,
    rows: ['m-2a'],
};

const VIEW: ReplyView = {
    stats: STATS,
    agentName: 'main',
    turn: 2,
    contextPercent: 30,
    glyphs: 'unicode',
};

function texts(view: ReplyView, columns: number): string[] {
    return replyHeaderCells(view, columns)
        .title.map((cell) => cell.text)
        .filter((text) => text !== ' · ');
}

function topLine(view: ReplyView, columns: number): string {
    return replyHeaderRow(view, columns, { isFirst: true })
        .map((cell) => cell.text)
        .join('');
}

describe('replyHeaderCells', () => {
    test('reads as one row, as wide as the space between the corners, at four widths', () => {
        for (const columns of [80, 110, 144, 200]) {
            const line = topLine(VIEW, columns);
            expect(line).toMatch(
                /^─ ☺ main · claude-opus-4 · high · thinking on · turn 2 ─+ 0:04 ─$/,
            );
            expect(displayWidth(line)).toBe(columns - 2);
        }
    });

    test('drops thinking, then effort, then model when narrow', () => {
        expect(texts(VIEW, 60)).toEqual([
            '☺ main',
            'claude-opus-4',
            'high',
            'turn 2',
        ]);
        expect(texts(VIEW, 46)).toEqual(['☺ main', 'claude-opus-4', 'turn 2']);
        expect(texts(VIEW, 32)).toEqual(['☺ main', 'turn 2']);
        for (const columns of [60, 46, 32]) {
            const line = topLine(VIEW, columns);
            expect(displayWidth(line)).toBe(columns - 2);
            expect(line).toMatch(/0:04 ─$/);
        }
    });

    test('the face follows the context use and the glyph set', () => {
        const calm = texts(VIEW, 80)[0];
        const full = texts({ ...VIEW, contextPercent: 90 }, 80)[0];
        expect(calm).toBe('☺ main');
        expect(full).toBe('☹ main');
        const nerd = texts({ ...VIEW, glyphs: 'nerd' }, 80)[0];
        expect(nerd).toMatch(/^\u{F0C71} main$/u);
    });

    test('shows the agent only without stats', () => {
        const view = { ...VIEW, stats: null, turn: null };
        expect(texts(view, 80)).toEqual(['☺ main']);
        expect(displayWidth(topLine(view, 80))).toBe(78);
    });
});

describe('reply footer cells as drawn', () => {
    test('read with one space each side of a dot and fit the inner width', () => {
        for (const columns of [80, 110, 144, 200]) {
            const inner = columns - 2;
            const line = replyFooterCells(
                STATS,
                { isFastMode: false },
                {
                    columns: inner,
                    glyphs: 'unicode',
                },
            )
                .map((cell) => cell.text)
                .join('');
            expect(line).toMatch(/^● done {2}out \S+ · /);
            expect(line).not.toMatch(/ {3}| {2}·|· {2}/);
            expect(displayWidth(line)).toBeLessThanOrEqual(inner);
        }
    });
});

describe('replyHeaderRow', () => {
    test('is the text between the corners at four widths, continued included', () => {
        for (const columns of [80, 110, 144, 200]) {
            for (const isFirst of [true, false]) {
                const row = replyHeaderRow(VIEW, columns, { isFirst });
                const text = row.map((cell) => cell.text).join('');
                expect(displayWidth(text)).toBe(columns - 2);
                expect(text).not.toMatch(/[┌┐]/);
            }
        }
    });
});

describe('findReplyStats', () => {
    const earlier: ReplyStats = {
        ...STATS,
        key: '1:0',
        turn: 1,
        rows: ['m-1'],
    };
    const later: ReplyStats = { ...STATS, key: '2:1', rows: ['m-2b'] };

    test('finds the entry whose rows hold the id, not the newest', () => {
        const replies = [earlier, STATS, later];
        expect(findReplyStats(replies, 'm-2a')).toBe(STATS);
        expect(findReplyStats(replies, 'm-2b')).toBe(later);
    });

    test('keeps an earlier turn entry after later turns', () => {
        expect(findReplyStats([earlier, STATS, later], 'm-1')).toBe(earlier);
    });

    test('skips a subagent entry holding the same id', () => {
        const sub: ReplyStats = { ...STATS, key: 'a1:0', agentId: 'a1' };
        expect(findReplyStats([sub], 'm-2a')).toBeNull();
    });

    test('is null when no entry holds the id', () => {
        expect(findReplyStats([earlier, STATS], 'm-9')).toBeNull();
    });

    test('an entry without rows matches nothing and does not throw', () => {
        const old = { ...STATS, rows: undefined } as unknown as ReplyStats;
        expect(findReplyStats([old], 'm-2a')).toBeNull();
    });
});

function stubState(on: On, replies: readonly ReplyStats[]): void {
    mock.clock(on);
    const values: Record<string, unknown> = {
        turn: { ...defaults.turn, number: 2 },
        replies,
        agents: [],
    };
    on('state.get', (_api, e) => {
        const key = (e as unknown as { key: string }).key;
        return { value: { value: values[key], version: 1 } };
    });
}

function expectCardTree(wrapper: FoundElement | undefined): void {
    expect(wrapper?.props.borderStyle).toBeUndefined();
    const kids = (wrapper?.children ?? []) as FoundElement[];
    expect(kids).toHaveLength(2);
    const [card, title] = kids as [FoundElement, FoundElement];
    expect(card.props.borderStyle).toBe('round');
    expect(card.props.position).toBeUndefined();
    expect(title.props).toMatchObject({
        position: 'absolute',
        top: 0,
        left: 1,
        width: 118,
    });
    const inside = card.children as FoundElement[];
    expect(inside.some((kid) => kid.props.position === 'absolute')).toBe(false);
}

const WIDTHS = [80, 110, 144, 200];

async function mountReply(
    $: Engine,
    props: { isFirstOfReply: boolean },
    columns = 120,
) {
    return $.ui.mount({
        plugin: 'hudmaxx',
        surface: 'terminal',
        component: 'AssistantMessage',
        requestId: 'm-2a',
        props: { text: 'hello', isFirstOfReply: props.isFirstOfReply },
        viewport: { columns, rows: 30 },
    });
}

describe('registerReplyCard', () => {
    test('draws a bordered box with the header over its top border', async ($, on) => {
        stubState(on, [STATS]);
        const m = await mountReply($, { isFirstOfReply: true });
        const boxes = await m.findAll({ type: 'Box' });
        expectCardTree(boxes[0]);
        expect(
            await m.find({ type: 'Text', text: 'claude-opus-4' }),
        ).toBeDefined();
        expect(await m.find({ type: 'Text', text: 'turn 2' })).toBeDefined();
        await m.drawn();
        await m.unmount();
    });

    test('the absolute header box is columns - 2 wide at four widths', async ($, on) => {
        stubState(on, [STATS]);
        for (const columns of WIDTHS) {
            const m = await mountReply($, { isFirstOfReply: true }, columns);
            const boxes = await m.findAll({ type: 'Box' });
            const kids = (boxes[0]?.children ?? []) as FoundElement[];
            const title = kids[1];
            expect(title?.props.position).toBe('absolute');
            expect(title?.props.width).toBe(columns - 2);
            await m.unmount();
        }
    });

    test('the body box has no top margin and no position prop', async ($, on) => {
        stubState(on, [STATS]);
        const m = await mountReply($, { isFirstOfReply: true });
        const boxes = await m.findAll({ type: 'Box' });
        const [card] = (boxes[0]?.children ?? []) as FoundElement[];
        const [body] = (card?.children ?? []) as FoundElement[];
        expect(body?.props.flexDirection).toBe('column');
        for (const prop of ['marginTop', 'margin', 'marginY', 'position']) {
            expect(body?.props[prop]).toBeUndefined();
        }
        await m.unmount();
    });

    test('a card whose id is in no entry draws no turn or figures', async ($, on) => {
        stubState(on, [{ ...STATS, rows: ['other'] }]);
        const m = await mountReply($, { isFirstOfReply: true });
        expect(
            await m.find({ type: 'Text', text: '\u{F01F5} main' }),
        ).toBeDefined();
        expect(await m.find({ type: 'Text', text: 'turn' })).toBeUndefined();
        expect(
            await m.find({ type: 'Text', text: 'claude-opus-4' }),
        ).toBeUndefined();
        await m.drawn();
        await m.unmount();
    });

    test('a later block of a reply gets a continued header', async ($, on) => {
        stubState(on, [STATS]);
        const m = await mountReply($, { isFirstOfReply: false });
        expect(m.find({ type: 'Text', text: 'continued' })).toBeDefined();
        await m.drawn();
        await m.unmount();
    });
});
