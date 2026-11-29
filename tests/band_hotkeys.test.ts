/**
 * Band hotkeys and the tools box: a turn start opens the box above the band,
 * keys 1 to 4 select its tab, the selected tab's key closes and reopens it,
 * and the engine's docked pane is never opened.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

const EXPECTED = [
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
    on('ui.open', () => {
        throw new Error('the docked pane must not be opened');
    });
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
        test(`key ${key} shows the box at ${tab}`, async ($, on) => {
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

function mountBand($: Engine, columns: number) {
    return $.ui.mount({
        plugin: 'hudmaxx',
        surface: 'terminal',
        component: 'AbovePrompt',
        requestId: 'hudmaxx',
        props: {
            hasSurvey: false,
            isCollapsed: false,
            isWorking: true,
            maxRows: 15,
            bodyColumns: columns,
            scroll: { offset: 0, bodyRows: 15 },
            view: {},
        },
        viewport: { columns, rows: 30 },
    });
}

describe('tools box', () => {
    test('opens on a turn start and key 2 switches it to the cache tab', async ($, on) => {
        const values = stubState(on);
        on('turn.start', () => ({ turnId: 't1' }));
        await $.turn.start({ text: 'hi', turnId: 't1' });
        expect(values.get('pane')).toMatchObject({
            tab: 'tools',
            isOpen: true,
        });
        const first = await mountBand($, 110);
        const tools = await first.find({ type: 'Text', text: /no tool calls/ });
        expect(tools).toBeDefined();
        await first.press({ key: '2' });
        await first.unmount();
        const second = await mountBand($, 110);
        const cache = await second.find({ type: 'Text', text: /^cache/ });
        expect(cache).toBeDefined();
        await second.unmount();
    });

    test('the selected tab key closes the box and a second press reopens it', async ($, on) => {
        const values = stubState(on);
        on('turn.start', () => ({ turnId: 't1' }));
        await $.turn.start({ text: 'hi', turnId: 't1' });
        const m = await mountBand($, 110);
        await m.press({ key: '1' });
        expect(values.get('pane')).toMatchObject({
            tab: 'tools',
            isOpen: false,
        });
        await m.unmount();
        const closed = await mountBand($, 110);
        const gone = await closed.find({ type: 'Text', text: /no tool calls/ });
        expect(gone).toBeUndefined();
        await closed.press({ key: '1' });
        expect(values.get('pane')).toMatchObject({
            tab: 'tools',
            isOpen: true,
        });
        await closed.unmount();
    });
});
