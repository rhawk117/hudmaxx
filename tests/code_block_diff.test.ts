/**
 * Code block surface: a diff block draws as coloured text rows, and a ts
 * block keeps the engine Code element.
 */
import { describe, expect, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import {
    diffRows,
    isDiffLanguage,
    isUnifiedDiff,
} from '../src/surfaces/code_block';

const DIFF_SOURCE =
    '@@ -1,2 +1,2 @@\n-const a = 1;\n+const a = 2;\n const b = 2;';

describe('isDiffLanguage', () => {
    test('accepts diff and patch only', () => {
        expect(isDiffLanguage('diff')).toBe(true);
        expect(isDiffLanguage('patch')).toBe(true);
        expect(isDiffLanguage('ts')).toBe(false);
        expect(isDiffLanguage('')).toBe(false);
    });
});

describe('isUnifiedDiff', () => {
    test('is true when a hunk header line is present', () => {
        expect(isUnifiedDiff(DIFF_SOURCE)).toBe(true);
        expect(isUnifiedDiff('--- a\n+++ b\n@@ -3 +3 @@\n-x\n+y')).toBe(true);
    });

    test('is false when there is no hunk header', () => {
        expect(isUnifiedDiff('-old\n+new')).toBe(false);
    });

    test('is false when @@ only appears in the middle of a line', () => {
        expect(isUnifiedDiff('-a @@ -1,2 +1,2 @@ b\n+c')).toBe(false);
        expect(isUnifiedDiff('+see @@ here')).toBe(false);
    });
});

async function mountBlock($: Engine, language: string, source: string) {
    return $.ui.mount({
        plugin: 'hudmaxx',
        surface: 'terminal',
        component: 'CodeBlock',
        requestId: 'site:code-block:abc:1',
        props: { language, source, isClosed: true },
        viewport: { columns: 120, rows: 30 },
    });
}

describe('diffRows', () => {
    const colors = { text: 'T', dim: 'D', ok: 'G', bad: 'R' };

    test('colours added green, removed red, hunk header and gutter dim', () => {
        const rows = diffRows(DIFF_SOURCE, colors);
        const colorOf = (row: number) => rows[row]?.[1]?.color;
        expect(colorOf(0)).toBe('D');
        expect(colorOf(1)).toBe('R');
        expect(colorOf(2)).toBe('G');
        expect(colorOf(3)).toBe('T');
        expect(rows[1]?.[0]).toEqual({ text: '2 ', color: 'D' });
    });

    test('draws file headers before the first hunk dim', () => {
        const rows = diffRows('--- a\n+++ b\n@@ -1 +1 @@\n-x\n+y\n', colors);
        expect(rows).toHaveLength(5);
        expect(rows[0]?.[1]?.color).toBe('D');
        expect(rows[1]?.[1]?.color).toBe('D');
        expect(rows[3]?.[1]?.color).toBe('R');
    });

    test('colours a diff block with no hunk header', () => {
        const rows = diffRows('-old\n+new\n same', colors);
        expect(rows.map((row) => row[1]?.color)).toEqual(['R', 'G', 'T']);
    });

    test('draws file headers dim after a first hunk too', () => {
        const source =
            '@@ -1 +1 @@\n-x\n+y\ndiff --git a/y b/y\nindex 1..2 100644\n--- a/y\n+++ b/y\n-z';
        const colorsOut = diffRows(source, colors).map((r) => r[1]?.color);
        expect(colorsOut).toEqual(['D', 'R', 'G', 'D', 'D', 'D', 'D', 'R']);
    });

    test('pads the gutter to the widest number', () => {
        const source = Array.from({ length: 10 }, () => ' x').join('\n');
        const rows = diffRows(source, colors);
        expect(rows[0]?.[0]?.text).toBe(' 1 ');
        expect(rows[9]?.[0]?.text).toBe('10 ');
    });
});

describe('registerCodeBlock diff', () => {
    test('draws a diff block as coloured rows, no Code element', async ($) => {
        const m = await mountBlock($, 'diff', DIFF_SOURCE);
        expect(await m.find({ type: 'Code' })).toBeUndefined();
        expect(
            await m.find({ type: 'Text', text: '-const a = 1;' }),
        ).toBeDefined();
        expect(
            await m.find({ type: 'Text', text: '+const a = 2;' }),
        ).toBeDefined();
        await m.drawn();
        await m.unmount();
    });

    test('draws a patch block and an untagged unified diff the same way', async ($) => {
        const patch = await mountBlock($, 'patch', DIFF_SOURCE);
        expect(await patch.find({ type: 'Code' })).toBeUndefined();
        await patch.drawn();
        await patch.unmount();
        const text = await mountBlock($, 'text', DIFF_SOURCE);
        expect(await text.find({ type: 'Code' })).toBeUndefined();
        await text.drawn();
        await text.unmount();
    });

    test('leaves a ts block to the Code element', async ($) => {
        const m = await mountBlock($, 'ts', 'const a = 1;');
        expect(await m.find({ type: 'Code' })).toBeDefined();
        await m.drawn();
        await m.unmount();
    });
});
