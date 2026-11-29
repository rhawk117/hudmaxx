/**
 * Code block surface: the header text, then the site mounted through the kit
 * for a ts block, a block with no language and a source over the cap.
 */
import { describe, expect, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import { MARKS } from '../src/palette/glyphs';
import { resolveTheme } from '../src/palette/themes';
import {
    MAX_SOURCE_CHARS,
    bashRows,
    codeHeader,
    isBashLanguage,
    isDiffBlock,
} from '../src/surfaces/code_block';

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

describe('bashRows', () => {
    const theme = resolveTheme('default');

    test('draws spans in syntax colours with a numbered gutter', () => {
        const rows = bashRows('ls -la\necho "a"\n', theme);
        expect(rows).toHaveLength(2);
        expect(rows[0]?.[0]?.text).toBe('1 ');
        expect(rows[0]?.[1]).toEqual({
            text: 'ls',
            color: theme.syntax.command,
        });
        expect(rows[1]?.[0]?.text).toBe('2 ');
    });

    test('keeps the source text unchanged, heredoc lines included', () => {
        const source = 'cat <<EOF\n  hi $X\nEOF\n\nls';
        const rows = bashRows(source, theme);
        const text = rows
            .map((row) =>
                row
                    .slice(1)
                    .map((s) => s.text)
                    .join(''),
            )
            .join('\n')
            .replaceAll(/^ $/gmu, '');
        expect(text).toBe(source);
    });

    test('recognises bash, sh, zsh and shell tags only', () => {
        for (const tag of ['bash', 'sh', 'zsh', 'shell', 'Bash']) {
            expect(isBashLanguage(tag)).toBe(true);
        }
        expect(isBashLanguage('ts')).toBe(false);
    });
});

describe('isDiffBlock', () => {
    const hunk = '@@ -1,2 +1,2 @@\n-a\n+b';

    test('keeps a bash-tagged block holding a hunk header out of the diff branch', () => {
        for (const tag of ['bash', 'sh', 'zsh', 'shell']) {
            expect(isDiffBlock(tag, hunk)).toBe(false);
        }
    });

    test('still takes diff and patch tags and an untagged hunk as diffs', () => {
        expect(isDiffBlock('diff', 'x')).toBe(true);
        expect(isDiffBlock('patch', 'x')).toBe(true);
        expect(isDiffBlock('', hunk)).toBe(true);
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

    test('numbers the drawn code from line 1', async ($) => {
        const m = await mountBlock($, 'ts', 'const a = 1;\nconst b = 2;');
        const code = await m.find({ type: 'Code' });
        expect(code?.props.startLine).toBe(1);
        await m.drawn();
        await m.unmount();
    });

    test('shows the path in the header when the language carries one', async ($) => {
        const m = await mountBlock($, 'ts:src/a.ts', 'x');
        expect(await m.find({ type: 'Text', text: 'src/a.ts' })).toBeDefined();
        await m.drawn();
        await m.unmount();
    });

    test('draws a bash block with a header and no engine Code', async ($) => {
        const m = await mountBlock($, 'bash', 'ls -la\necho hi');
        expect(
            await m.find({ type: 'Text', text: ` ${MARKS.dot} 2 lines` }),
        ).toBeDefined();
        expect(await m.find({ type: 'Code' })).toBeUndefined();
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
