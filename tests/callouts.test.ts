/**
 * Callouts: splitCallouts by hand, then the reply card mounted with no
 * callout (engine body alone) and with a warning (label and color role).
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { splitCallouts } from '../src/render/callouts';
import { resolveTheme } from '../src/palette/themes';
import { DEFAULT_THEME_ID } from '../src/palette/themes';

describe('splitCallouts', () => {
    test('a text without callouts is one prose part', () => {
        const text = 'hello\n> quoted\nworld';
        expect(splitCallouts(text)).toEqual([{ kind: 'prose', text }]);
    });

    test('cuts one note out of the prose', () => {
        expect(splitCallouts('before\n> [!NOTE]\n> body\nafter')).toEqual([
            { kind: 'prose', text: 'before' },
            { kind: 'note', text: 'body' },
            { kind: 'prose', text: 'after' },
        ]);
    });

    test('a warning between two prose parts, any letter case', () => {
        expect(splitCallouts('a\n> [!Warning] careful\n> more\nb')).toEqual([
            { kind: 'prose', text: 'a' },
            { kind: 'warning', text: 'careful\nmore' },
            { kind: 'prose', text: 'b' },
        ]);
    });

    test('a marker inside a code fence is not a callout', () => {
        const text = '```\n> [!NOTE]\n> x\n```';
        expect(splitCallouts(text)).toEqual([{ kind: 'prose', text }]);
    });

    test('a callout at the very end', () => {
        expect(splitCallouts('a\n> [!NOTE]\n> last')).toEqual([
            { kind: 'prose', text: 'a' },
            { kind: 'note', text: 'last' },
        ]);
    });
});

function stubState(on: On): void {
    mock.clock(on);
    const values: Record<string, unknown> = {
        turn: { ...defaults.turn, number: 2 },
        replies: [],
        agents: [],
    };
    on('state.get', (_api, e) => {
        const key = (e as unknown as { key: string }).key;
        return { value: { value: values[key], version: 1 } };
    });
}

async function mountText($: Engine, text: string) {
    return $.ui.mount({
        plugin: 'hudmaxx',
        surface: 'terminal',
        component: 'AssistantMessage',
        requestId: 'reply-callout',
        props: { text, isFirstOfReply: true },
        viewport: { columns: 120, rows: 30 },
    });
}

describe('reply card callouts', () => {
    test('a text without callouts draws no callout label', async ($, on) => {
        stubState(on);
        const m = await mountText($, 'plain text');
        expect(await m.find({ type: 'Text', text: 'Note' })).toBeUndefined();
        expect(await m.find({ type: 'Text', text: 'Warning' })).toBeUndefined();
        await m.drawn();
        await m.unmount();
    });

    test('a warning draws its label in the warning color', async ($, on) => {
        stubState(on);
        const m = await mountText($, 'a\n> [!WARNING]\n> careful\nb');
        const label = await m.find({ type: 'Text', text: 'Warning' });
        expect(label).toBeDefined();
        const color = resolveTheme(DEFAULT_THEME_ID).colors.warning;
        expect(label?.props.color).toBe(color);
        expect(await m.find({ type: 'Text', text: 'careful' })).toBeDefined();
        await m.drawn();
        await m.unmount();
    });
});
