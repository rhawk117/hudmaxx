/**
 * Reply card surface: header cells by hand at four widths, the stats lookup,
 * then the site mounted through the kit with state stubbed by key.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { ReplyStats } from '../src/adapter/state';
import { findReplyStats, replyHeaderCells } from '../src/surfaces/reply_card';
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
    rows: [],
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

    test('shows the agent and the turn only without stats', () => {
        expect(texts({ ...VIEW, stats: null }, 80)).toEqual(['main', 'turn 2']);
    });
});

describe('findReplyStats', () => {
    const earlier: ReplyStats = { ...STATS, key: '1:0', turn: 1 };
    const later: ReplyStats = { ...STATS, key: '2:1' };

    test('finds the last reply of the turn', () => {
        expect(findReplyStats([earlier, STATS, later], {}, 2)).toBe(later);
    });

    test('skips a newer subagent entry of the same turn', () => {
        const sub: ReplyStats = { ...STATS, key: 'a1:0', agentId: 'a1' };
        expect(findReplyStats([STATS, sub], {}, 2)).toBe(STATS);
    });

    test('is null when the turn has no reply', () => {
        expect(findReplyStats([earlier], {}, 2)).toBeNull();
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
        requestId: 'reply-1',
        props: { text: 'hello', isFirstOfReply: props.isFirstOfReply },
        viewport: { columns: 120, rows: 30 },
    });
}

describe('registerReplyCard', () => {
    test('draws the header above the engine body', async ($, on) => {
        stubState(on, [STATS]);
        const m = await mountReply($, { isFirstOfReply: true });
        expect(m.find({ type: 'Text', text: 'claude-opus-4' })).toBeDefined();
        expect(m.find({ type: 'Text', text: '  turn 2' })).toBeDefined();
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
