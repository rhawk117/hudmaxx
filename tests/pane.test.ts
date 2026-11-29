/**
 * Pane model: the four tab builders and the two state writes. A turn start
 * opens the box, a tab key selects its tab, and the selected tab's key
 * closes or reopens it.
 */
import type { ElementTable } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { PaneState } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { DEFAULT_CONFIG } from '../src/signals/config';
import { PANE_TABS, TABS, tabKeys } from '../src/surfaces/pane';
import type { PaneView } from '../src/surfaces/pane/view';

const VIEW: PaneView = {
    tools: defaults.tools,
    step: defaults.step,
    agents: defaults.agents,
    measure: defaults.measure,
    pane: defaults.pane,
    config: DEFAULT_CONFIG,
    theme: resolveTheme(DEFAULT_CONFIG.theme),
    glyphs: DEFAULT_CONFIG.glyphs,
    now: 0,
};

describe('TABS', () => {
    test('the tools tab reads "no tool calls yet" and the cache tab starts with "cache"', () => {
        const tools = TABS.tools(VIEW, 80, 10);
        const cache = TABS.cache(VIEW, 80, 10);
        expect(tools[0]?.[0]?.text).toBe('no tool calls yet');
        expect(cache[0]?.[0]?.text).toBe('cache');
    });

    test('every tab has a builder and keys 1 to 4', () => {
        expect(PANE_TABS.map((info) => info.key)).toEqual(['1', '2', '3', '4']);
        for (const { tab } of PANE_TABS) {
            expect(typeof TABS[tab]).toBe('function');
        }
    });
});

interface ButtonProps {
    key: string;
    onPress: () => Promise<void>;
}

describe('pane state', () => {
    test('the first turn start opens the box and a box the user closed stays closed', async ($, on) => {
        const values = new Map<string, unknown>();
        mock.clock(on);
        on('turn.start', () => ({ turnId: 't1' }));
        on('state.get', (_api, event) => {
            const { key } = event as unknown as { key: string };
            return { value: { value: values.get(key), version: 1 } };
        });
        on('state.set', (_api, event) => {
            const write = event as unknown as { key: string; value: unknown };
            values.set(write.key, write.value);
            return { value: { isSet: true, version: 1 } };
        });
        await $.turn.start({ text: 'hi', turnId: 't1' });
        expect(values.get('pane')).toEqual({
            tab: 'tools',
            isOpen: true,
            isPlaced: true,
        });
        values.set('pane', { tab: 'tools', isOpen: false, isPlaced: true });
        await $.turn.start({ text: 'again', turnId: 't1' });
        expect(values.get('pane')).toMatchObject({ isOpen: false });
    });

    test('key 1 selects the tools tab and opens the box', async () => {
        let pane: PaneState = { tab: 'cache', isOpen: false, isPlaced: true };
        const state = {
            pane: {
                get: () => Promise.resolve(pane),
                update: (fn: (current: PaneState) => PaneState) => {
                    pane = fn(pane);
                    return Promise.resolve();
                },
            },
        };
        const table = Object.fromEntries([
            ['Button', (props: ButtonProps) => props],
        ]) as unknown as ElementTable;
        const buttons = tabKeys(
            table,
            state as never,
        ) as unknown as ButtonProps[];
        const first = buttons.find((button) => button.key === '1');
        await first?.onPress();
        expect(pane).toEqual({ tab: 'tools', isOpen: true, isPlaced: true });
    });
});
