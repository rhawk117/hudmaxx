/**
 * Reply card surface: header cells by hand at four widths, the stats lookup,
 * then the site mounted through the kit with state stubbed by key.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { ReplyStats } from '../src/adapter/state';
import { displayWidth } from '../src/render/width';
import { findReplyStats, replyHeaderCells } from '../src/surfaces/reply_card';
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

const VIEW: ReplyView = { stats: STATS, agentName: 'main', turn: 2 };

function texts(view: ReplyView, columns: number): string[] {
    return replyHeaderCells(view, columns).map((cell) => cell.text);
}

describe('replyHeaderCells', () => {
    test('shows every cell at 80, 110, 144 and 200 columns', () => {
        for (const columns of [80, 110, 144, 200]) {
            expect(texts(VIEW, columns)).toEqual([
                'main',
                'claude-opus-4',
                'turn 2',
                'high',
                'thinking on',
                '4.2s',
            ]);
        }
    });

    test('drops elapsed first and the agent last when narrow', () => {
        expect(texts(VIEW, 50)).toEqual([
            'main',
            'claude-opus-4',
            'turn 2',
            'high',
            'thinking on',
        ]);
        expect(texts(VIEW, 4)).toEqual(['main']);
    });

    test('shows the agent only without stats', () => {
        expect(texts({ ...VIEW, stats: null, turn: null }, 80)).toEqual([
            'main',
        ]);
    });
});

describe('reply footer cells as drawn', () => {
    test('read with one space each side of a dot and fit the inner width', () => {
        for (const columns of [80, 110, 144, 200]) {
            const inner = columns - 4;
            const line = replyFooterCells(STATS, false, inner)
                .map((cell) => cell.text)
                .join('');
            expect(line).toMatch(/^● done {2}out \S+ · /);
            expect(line).not.toMatch(/ {3}| {2}·|· {2}/);
            expect(displayWidth(line)).toBeLessThanOrEqual(inner);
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

async function mountReply($: Engine, props: { isFirstOfReply: boolean }) {
    return $.ui.mount({
        plugin: 'hudmaxx',
        surface: 'terminal',
        component: 'AssistantMessage',
        requestId: 'm-2a',
        props: { text: 'hello', isFirstOfReply: props.isFirstOfReply },
        viewport: { columns: 120, rows: 30 },
    });
}

describe('registerReplyCard', () => {
    test('draws the header above the engine body', async ($, on) => {
        stubState(on, [STATS]);
        const m = await mountReply($, { isFirstOfReply: true });
        expect(
            await m.find({ type: 'Text', text: 'claude-opus-4' }),
        ).toBeDefined();
        expect(await m.find({ type: 'Text', text: 'turn 2' })).toBeDefined();
        await m.drawn();
        await m.unmount();
    });

    test('a card whose id is in no entry draws no turn or figures', async ($, on) => {
        stubState(on, [{ ...STATS, rows: ['other'] }]);
        const m = await mountReply($, { isFirstOfReply: true });
        expect(await m.find({ type: 'Text', text: 'main' })).toBeDefined();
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
