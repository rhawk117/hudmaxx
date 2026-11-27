/**
 * Code block surface: a diff or patch block draws through the Code element
 * with the diff format, and a ts block keeps the source format.
 */
import { describe, expect, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import { isDiffLanguage } from '../src/surfaces/code_block';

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

    test('leaves a ts block in the source format', async ($) => {
        const m = await mountBlock($, 'ts', 'const a = 1;');
        const code = await m.find({ type: 'Code' });
        expect(code).toMatchObject({ props: { format: 'source' } });
        await m.drawn();
        await m.unmount();
    });
});
