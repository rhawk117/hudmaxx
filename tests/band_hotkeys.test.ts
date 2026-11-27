/**
 * Band hotkeys: after a turn start, pressing 1 to 4 on the mounted band sets
 * pane.tab and leaves the pane open.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

const EXPECTED = [
    { key: '1', tab: 'tools' },
    { key: '2', tab: 'cache' },
    { key: '3', tab: 'agents' },
    { key: '4', tab: 'limits' },
] as const;

interface StateEvent {
    key: string;
    value: unknown;
}

function stubState(on: On): Map<string, unknown> {
    const values = new Map<string, unknown>();
    mock.clock(on);
    on('ui.open', () => ({ value: { isPlaced: true } }));
    on('state.get', (_api, e) => {
        const { key } = e as unknown as StateEvent;
        return { value: { value: values.get(key), version: 1 } };
    });
    on('state.set', (_api, e) => {
        const event = e as unknown as StateEvent;
        values.set(event.key, event.value);
        return { value: { isSet: true, version: 1 } };
    });
    return values;
}

describe('band hotkeys', () => {
    for (const { key, tab } of EXPECTED) {
        test(`key ${key} opens the pane at ${tab}`, async ($, on) => {
            const values = stubState(on);
            on('turn.start', () => ({ turnId: 't1' }));
            await $.turn.start({ text: 'hi', turnId: 't1' });
            const m = await $.ui.mount({
                plugin: 'hudmaxx',
                surface: 'terminal',
                component: 'AbovePrompt',
                requestId: 'hudmaxx',
                props: {
                    hasSurvey: false,
                    isCollapsed: false,
                    isWorking: true,
                    maxRows: 15,
                    bodyColumns: 100,
                    scroll: { offset: 0, bodyRows: 15 },
                    view: {},
                },
                viewport: { columns: 120, rows: 30 },
            });
            await m.press({ key });
            expect(values.get('pane')).toMatchObject({ tab, isOpen: true });
            await m.unmount();
        });
    }
});
