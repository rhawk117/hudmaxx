/**
 * Reply footer cells: the text at four widths, a reply without cache
 * writes, both write lifetimes, and a model with no price.
 */
import { describe, expect, test } from 'claude-code/testing';

import type { ReplyStats } from '../src/adapter/state';
import { statusGlyph } from '../src/palette/glyphs';
import type { GlyphSet } from '../src/palette/glyphs';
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

function line(
    stats: ReplyStats,
    columns: number,
    glyphs: GlyphSet = 'unicode',
): string {
    return replyFooterCells(stats, { isFastMode: false }, { columns, glyphs })
        .map((cell) => cell.text)
        .join('');
}

describe('replyFooterCells glyph setting', () => {
    test('the state mark is the nerd one for nerd and the plain one for unicode', () => {
        const nerd = statusGlyph('running', 'nerd');
        const plain = statusGlyph('running', 'unicode');
        expect(line(STATS, 200, 'nerd')).toMatch(new RegExp(`^${nerd} done`));
        expect(line(STATS, 200, 'unicode')).toMatch(
            new RegExp(`^${plain} done`),
        );
        expect(nerd).not.toBe(plain);
    });
});

describe('replyFooterCells', () => {
    test('reads state, out, speed, in, cache, hit, wrote and cost when wide', () => {
        const text = line(STATS, 200);
        expect(text).toMatch(
            /^● done {2}out 1\.2k · 300 tok\/s · in 500 · cache read 8k · hit 75% · wrote 2\.1k@5m · ≈\$\d.* API-eq$/,
        );
    });

    test('never exceeds the width and keeps state, out and cost at 80, 110, 144 and 200', () => {
        for (const columns of [80, 110, 144, 200]) {
            const text = line(STATS, columns);
            expect(displayWidth(text)).toBeLessThanOrEqual(columns);
            expect(text).toContain('● done');
            expect(text).toContain('out 1.2k');
            expect(text).toMatch(/API-eq$/);
        }
    });

    test('drops tok/s, then wrote, then in, then hit as the row narrows', () => {
        const lines = [94, 82, 66, 57].map((columns) => line(STATS, columns));
        expect(lines[0]).not.toContain('tok/s');
        expect(lines[0]).toContain('wrote');
        expect(lines[1]).not.toContain('wrote');
        expect(lines[1]).toContain('in 500');
        expect(lines[2]).not.toContain('in 500');
        expect(lines[2]).toContain('hit 75%');
        expect(lines[3]).not.toContain('hit');
        expect(lines[3]).toContain('cache read 8k');
    });

    test('names both lifetimes when both were written', () => {
        const usage = { ...STATS.usage, cacheWrite1h: 1_000 };
        expect(line({ ...STATS, usage }, 200)).toContain('wrote 2.1k@5m 1k@1h');
    });

    test('has no wrote cell when nothing was written', () => {
        const usage = { ...STATS.usage, cacheWrite5m: 0 };
        expect(line({ ...STATS, usage }, 200)).not.toContain('wrote');
    });

    test('has no speed with no api time and no cost with no price', () => {
        const stats = { ...STATS, apiMs: 0, model: 'unknown-model' };
        const text = line(stats, 200);
        expect(text).not.toContain('tok/s');
        expect(text).not.toContain('API-eq');
    });
});
