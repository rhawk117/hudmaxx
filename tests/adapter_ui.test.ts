/**
 * UI adapter: constructors, panes, toasts and notices are all reachable
 * through createUi, driven by a recording stand-in for the API object.
 */
import type { EngineInterface, RenderElement } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import { createUi } from '../src/adapter/ui';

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
});
