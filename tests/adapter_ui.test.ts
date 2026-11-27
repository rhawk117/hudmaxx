/**
 * UI adapter: constructors, panes, toasts and notices are all reachable
 * through createUi, driven by a recording stand-in for the API object.
 */
import type { EngineInterface, RenderElement } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import { createUi } from '../src/adapter/ui';
import { stripControl } from '../src/render/clean';

type UiHost = Pick<EngineInterface, 'ui'>;

const SURFACE = { surface: 'terminal', component: 'Pane' } as const;

function element(type: 'Box' | 'Text', props: object): RenderElement {
    return { type, props } as unknown as RenderElement;
}

function createHost(calls: string[]): UiHost {
    const ui = {
        resolve: () => ({
            ['Box']: (props: object) => element('Box', props),
            ['Text']: (props: object) => element('Text', props),
        }),
        open: (args: { id: string }) => {
            calls.push(`open:${args.id}`);
            return Promise.resolve({ isPlaced: true as const });
        },
        toast: (text: string) => {
            calls.push(`toast:${text}`);
        },
        notice: (toolUseId: string, text: string) => {
            calls.push(`notice:${toolUseId}:${text}`);
        },
    };
    // NOTE:: the stand-in implements only the four ui members the adapter calls.
    return { ui } as unknown as UiHost;
}

describe('createUi', () => {
    test('opens a pane, shows a toast and a notice through the adapter', async () => {
        const calls: string[] = [];
        const ui = createUi(createHost(calls));
        const result = await ui.openPane({ id: 'hud', title: 'Hud' });
        ui.toast('hello');
        ui.notice('tool-1', 'checked');
        expect(result.isPlaced).toBe(true);
        expect(calls).toEqual([
            'open:hud',
            'toast:hello',
            'notice:tool-1:checked',
        ]);
    });

    test('hands out element constructors', () => {
        const ui = createUi(createHost([]));
        expect(typeof ui.elements(SURFACE).Box).toBe('function');
    });

    test('builds one row from colored and uncolored spans', () => {
        const ui = createUi(createHost([]));
        const row = ui.line(SURFACE, [
            { text: 'a', color: '#ff0000' },
            { text: 'b', color: null },
        ]);
        const json = JSON.stringify(row);
        expect(json).toContain('#ff0000');
        expect(json).toContain('"row"');
        expect(json).not.toContain('"color":null');
    });

    test('cleans toast and notice texts and keeps plain text as is', () => {
        const calls: string[] = [];
        const ui = createUi(createHost(calls));
        ui.toast('a\u001b[31mred\u001b[0m\u0007b');
        ui.notice('tool-1', 'plain text');
        expect(calls).toEqual(['toast:ared b', 'notice:tool-1:plain text']);
    });
});

describe('stripControl', () => {
    test('removes whole escape sequences and spaces out other controls', () => {
        expect(stripControl('a\u001b[31mred\u001b[0mb')).toBe('aredb');
        expect(stripControl('a\u001b]0;title\u0007b')).toBe('ab');
        expect(stripControl('a\u001bMb')).toBe('ab');
        expect(stripControl('a\u0007\u0000\u007f\u009bb\tc')).toBe('a b c');
        expect(stripControl('plain ünï text')).toBe('plain ünï text');
    });
});

describe('createUi mounted', () => {
    test('a row and a Text with control characters validate', async ($, on) => {
        on('ui.render', { component: 'Pane', requestId: 'clean' }, ($$, e) => {
            const ui = createUi($$);
            const table = ui.elements(e);
            const row = ui.line(e, [
                { text: 'a\u001b[31mred\u001b[0m', color: '#ff0000' },
                { text: 'b\u0007c', color: null },
            ]);
            return table.Box({
                children: [
                    row,
                    table.Text({
                        children: ['d\u0000e\u007f', 'f\u009bg'],
                    }),
                ],
            });
        });
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'Pane',
            requestId: 'clean',
            props: {
                title: 't',
                isFocused: true,
                bodyColumns: 100,
                placement: 'inline',
                scroll: { offset: 0, bodyRows: 20 },
                view: {},
            },
            viewport: { columns: 120, rows: 30 },
        });
        expect(m.find({ type: 'Text', text: 'b c' })).toBeDefined();
        expect(m.find({ type: 'Text', text: 'red' })).toBeDefined();
        await m.drawn();
        await m.unmount();
    });
});
