/**
 * Reply footer cells: the text at four widths, a reply without cache
 * writes, both write lifetimes, and a model with no price.
 */
import { describe, expect, test } from 'claude-code/testing';

import type { ReplyStats } from '../src/adapter/state';
import { displayWidth } from '../src/render/width';
import { replyFooterCells } from '../src/surfaces/reply_footer';

const STATS: ReplyStats = {
    key: '2:0',
    turn: 2,
    model: 'claude-opus-4-8',
    effort: null,
    isThinking: false,
    usage: {
        input: 500,
        cacheRead: 8_000,
        cacheWrite5m: 2_100,
        cacheWrite1h: 0,
        output: 1_200,
    },
    apiMs: 4_000,
    agentId: null,
    rows: [],
};

function texts(stats: ReplyStats, columns: number): string[] {
    return replyFooterCells(stats, false, columns).map((cell) => cell.text);
}

describe('replyFooterCells', () => {
    test('shows every figure at 80, 110, 144 and 200 columns', () => {
        for (const columns of [80, 110, 144, 200]) {
            const cells = texts(STATS, columns);
            expect(cells.slice(0, 6)).toEqual([
                'out 1.2k',
                '300 tok/s',
                'in 500',
                'cache 8k',
                'hit 75%',
                'w 2.1k@5m',
            ]);
            expect(cells[6]).toMatch(/^≈\$\d.* API-eq$/);
            expect(displayWidth(cells.join('  '))).toBeLessThanOrEqual(columns);
        }
    });

    test('drops the lowest priority cells when narrow', () => {
        expect(texts(STATS, 20)).toEqual(['out 1.2k', '300 tok/s']);
    });

    test('drops the write cell when nothing was written', () => {
        const usage = { ...STATS.usage, cacheWrite5m: 0 };
        const cells = texts({ ...STATS, usage }, 200);
        expect(cells.some((text) => text.startsWith('w '))).toBe(false);
    });

    test('names both lifetimes when both were written', () => {
        const usage = { ...STATS.usage, cacheWrite1h: 1_000 };
        expect(texts({ ...STATS, usage }, 200)).toContain('w 2.1k@5m 1k@1h');
    });

    test('drops speed with no api time and the cost with no price', () => {
        const stats = { ...STATS, apiMs: 0, model: 'unknown-model' };
        expect(texts(stats, 200)).toEqual([
            'out 1.2k',
            'in 500',
            'cache 8k',
            'hit 75%',
            'w 2.1k@5m',
        ]);
    });
});
