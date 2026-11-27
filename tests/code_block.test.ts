/**
 * Code block surface: the header text, then the site mounted through the kit
 * for a ts block, a block with no language and a source over the cap.
 */
import { describe, expect, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import { MARKS } from '../src/palette/glyphs';
import { MAX_SOURCE_CHARS, codeHeader } from '../src/surfaces/code_block';

describe('codeHeader', () => {
    test('counts lines and ignores one trailing newline', () => {
        expect(codeHeader('ts', 'a\nb\nc')).toBe(`ts ${MARKS.dot} 3 lines`);
        expect(codeHeader('ts', 'a\nb\n')).toBe(`ts ${MARKS.dot} 2 lines`);
    });

    test('says 1 line for one line and for an empty source', () => {
        expect(codeHeader('ts', 'a')).toBe(`ts ${MARKS.dot} 1 line`);
        expect(codeHeader('ts', '')).toBe(`ts ${MARKS.dot} 1 line`);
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

describe('registerCodeBlock', () => {
    test('draws a ts block with a header and line numbers', async ($) => {
        const m = await mountBlock($, 'ts', 'const a = 1;\nconst b = 2;');
        expect(await m.find({ type: 'Text', text: 'ts' })).toBeDefined();
        expect(
            await m.find({ type: 'Text', text: ` ${MARKS.dot} 2 lines` }),
        ).toBeDefined();
        expect(await m.find({ type: 'Code' })).toBeDefined();
        await m.drawn();
        await m.unmount();
    });

    test('shows the path in the header when the language carries one', async ($) => {
        const m = await mountBlock($, 'ts:src/a.ts', 'x');
        expect(await m.find({ type: 'Text', text: 'src/a.ts' })).toBeDefined();
        await m.drawn();
        await m.unmount();
    });

    test('leaves a block with no language to the engine', async ($) => {
        const m = await mountBlock($, '', 'plain');
        expect(
            await m.find({ type: 'Text', text: ` ${MARKS.dot} 1 line` }),
        ).toBeUndefined();
        await m.drawn();
        await m.unmount();
    });

    test('leaves a source over the cap to the engine', async ($) => {
        const m = await mountBlock($, 'ts', 'x'.repeat(MAX_SOURCE_CHARS + 1));
        expect(
            await m.find({ type: 'Text', text: ` ${MARKS.dot} 1 line` }),
        ).toBeUndefined();
        await m.drawn();
        await m.unmount();
    });
});
