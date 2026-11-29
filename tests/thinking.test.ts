/**
 * Thinking block: heading, rail and fold text, the accent on code words, line
 * widths at 80, 110, 144 and 200 in both glyph sets, and italic reaching the
 * drawn Text through the AssistantMessage site.
 */
import { describe, expect, test } from 'claude-code/testing';

import { thoughtGlyph } from '../src/palette/glyphs';
import { stripControl } from '../src/render/clean';
import type { Cell } from '../src/render/layout';
import { displayWidth } from '../src/render/width';
import { isCode, thinkingRows } from '../src/surfaces/thinking';

const WIDTHS = [80, 110, 144, 200];
const SHORT = 'Check the cut path first.';
const LONG = [
    'The capture shows the ellipsis on its own row, so the Text is wider than the box.',
    'clipCells appends the ellipsis to the last kept cell; if the engine wraps at the hyphen',
    'the ellipsis lands alone on the next line. Make it its own cell so it cannot wrap off.',
    'Check src/surfaces/tool_tree.ts:245 for the mark width too, and `markCell` as well.',
].join('\n');

function text(row: readonly Cell[]): string {
    return row.map((entry) => stripControl(entry.text)).join('');
}

describe('thinkingRows', () => {
    test('a short thought shows in full under an open heading', () => {
        const rows = thinkingRows({
            text: SHORT,
            columns: 80,
            glyphs: 'unicode',
        });
        expect(rows).toHaveLength(2);
        expect(text(rows[0] ?? [])).toBe('▾ ∴ thought · 5 words · 1 line');
        expect(text(rows[1] ?? [])).toBe(`▏ ${SHORT}`);
    });

    test('a long thought folds to its first line and a note', () => {
        const rows = thinkingRows({ text: LONG, columns: 80, glyphs: 'nerd' });
        expect(rows).toHaveLength(3);
        const head = text(rows[0] ?? []);
        expect(head.startsWith(`▸ ${thoughtGlyph('nerd')} thought · `)).toBe(
            true,
        );
        expect(text(rows[2] ?? [])).toMatch(
            /^▏ ┄ \d+ more lines folded · ctrl\+o to unfold$/u,
        );
    });

    test('rail, heading word and body are lavender, counts and note dim', () => {
        const rows = thinkingRows({
            text: LONG,
            columns: 80,
            glyphs: 'unicode',
        });
        const [head, body, fold] = rows;
        expect(head?.map((entry) => entry.role)).toEqual([
            'lavender',
            'lavender',
            'dim',
        ]);
        expect(head?.[1]?.italic).toBe(true);
        expect(body?.[0]).toMatchObject({ text: '▏ ', role: 'lavender' });
        expect(body?.slice(1).every((entry) => entry.italic === true)).toBe(
            true,
        );
        expect(fold?.[1]).toMatchObject({ role: 'dim', italic: true });
    });

    test('code words take the accent', () => {
        for (const word of [
            'src/a/b.ts',
            'tool_tree.ts:245,',
            '`markCell`',
            'clipCells',
        ]) {
            expect(isCode(word)).toBe(true);
        }
        expect(isCode('ellipsis')).toBe(false);
        const rows = thinkingRows({
            text: 'see src/surfaces/thinking.ts:12 now',
            columns: 80,
            glyphs: 'unicode',
        });
        const accent = rows[1]?.find((entry) => entry.role === 'accent');
        expect(accent?.text).toBe(' src/surfaces/thinking.ts:12');
    });

    test('every line fits the width in both glyph sets', () => {
        const long = `${LONG} ${'x'.repeat(250)}`;
        const cases = (['unicode', 'nerd'] as const).flatMap((glyphs) =>
            WIDTHS.flatMap((columns) =>
                [SHORT, long, 'a\tb\tc'].map((source) => ({
                    text: source,
                    columns,
                    glyphs,
                })),
            ),
        );
        for (const input of cases) {
            for (const row of thinkingRows(input)) {
                expect(displayWidth(text(row))).toBeLessThanOrEqual(
                    input.columns,
                );
            }
        }
    });

    test('an empty thought draws nothing', () => {
        expect(
            thinkingRows({ text: ' \n ', columns: 80, glyphs: 'unicode' }),
        ).toEqual([]);
    });
});

describe('AssistantMessage with isSummary', () => {
    test('draws the heading with italic reaching the Text', async ($) => {
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'AssistantMessage',
            requestId: 'm-think',
            props: { text: SHORT, isFirstOfReply: true, isSummary: true },
            viewport: { columns: 100, rows: 30 },
        });
        const word = await m.find({ type: 'Text', text: 'thought' });
        expect(word?.props.italic).toBe(true);
        expect(await m.find({ type: 'Text', text: SHORT })).toBeDefined();
    });
});
