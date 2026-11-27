/**
 * Code block surface: a closed mermaid block draws its diagram, falls back to
 * the cached diagram or the source when it cannot be rendered.
 */
import { describe, expect, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';
import type { On } from 'claude-code';

import { mermaidKey } from '../src/surfaces/code_block';

const GOOD = 'graph TD\nA --> B';
const BAD = 'this is not mermaid at all';
const CACHED = 'CACHED-DIAGRAM-ROW';

function seedMermaid(on: On, seed: Record<string, string>): void {
    on('state.get', (_api, e) => {
        const key = (e as unknown as { key: string }).key;
        const value = key === 'mermaid' ? seed : undefined;
        return { value: { value, version: 1 } };
    });
}

async function mountBlock(
    $: Engine,
    source: string,
    options: { isClosed: boolean },
) {
    return $.ui.mount({
        plugin: 'hudmaxx',
        surface: 'terminal',
        component: 'CodeBlock',
        requestId: 'site:code-block:abc:1',
        props: { language: 'mermaid', source, isClosed: options.isClosed },
        viewport: { columns: 120, rows: 30 },
    });
}

describe('mermaidKey', () => {
    test('is stable per source and differs between sources', () => {
        expect(mermaidKey(GOOD)).toBe(mermaidKey(GOOD));
        expect(mermaidKey(GOOD)).not.toBe(mermaidKey(BAD));
    });
});

describe('registerCodeBlock mermaid', () => {
    test('draws a good block as a diagram', async ($, on) => {
        seedMermaid(on, {});
        const m = await mountBlock($, GOOD, { isClosed: true });
        expect(await m.find({ type: 'Text', text: 'mermaid' })).toBeDefined();
        expect(
            await m.find({ type: 'Text', text: ' · diagram' }),
        ).toBeDefined();
        await m.drawn();
        await m.unmount();
    });

    test('draws a bad block with no cache as source', async ($, on) => {
        seedMermaid(on, {});
        const m = await mountBlock($, BAD, { isClosed: true });
        const code = await m.find({ type: 'Code' });
        expect(code).toMatchObject({ props: { source: BAD } });
        await m.unmount();
    });

    test('draws the cached diagram for a bad block', async ($, on) => {
        seedMermaid(on, { [mermaidKey(BAD)]: CACHED });
        const m = await mountBlock($, BAD, { isClosed: true });
        expect(await m.find({ type: 'Text', text: CACHED })).toBeDefined();
        await m.unmount();
    });

    test('draws an open block as source', async ($, on) => {
        seedMermaid(on, {});
        const m = await mountBlock($, GOOD, { isClosed: false });
        const code = await m.find({ type: 'Code' });
        expect(code).toMatchObject({ props: { source: GOOD } });
        await m.unmount();
    });
});
