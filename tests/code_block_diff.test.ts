/**
 * Code block surface: a diff or patch block draws through the Code element
 * with the diff format, and a ts block keeps the source format.
 */
import { describe, expect, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import { isDiffLanguage, isUnifiedDiff } from '../src/surfaces/code_block';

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

describe('registerCodeBlock diff', () => {
    test('draws a diff block in the diff format', async ($) => {
        const m = await mountBlock($, 'diff', DIFF_SOURCE);
        const code = await m.find({ type: 'Code' });
        expect(code).toMatchObject({ props: { format: 'diff' } });
        await m.drawn();
        await m.unmount();
    });

    test('draws a patch block in the diff format', async ($) => {
        const m = await mountBlock($, 'patch', DIFF_SOURCE);
        const code = await m.find({ type: 'Code' });
        expect(code).toMatchObject({ props: { format: 'diff' } });
        await m.drawn();
        await m.unmount();
    });

    test('draws a headerless diff block as source, language kept', async ($) => {
        const m = await mountBlock($, 'diff', '-old\n+new');
        const code = await m.find({ type: 'Code' });
        expect(code).toMatchObject({
            props: { format: 'source', language: 'diff' },
        });
        await m.drawn();
        await m.unmount();
    });

    test('leaves a ts block in the source format', async ($) => {
        const m = await mountBlock($, 'ts', 'const a = 1;');
        const code = await m.find({ type: 'Code' });
        expect(code).toMatchObject({ props: { format: 'source' } });
        await m.drawn();
        await m.unmount();
    });
});
