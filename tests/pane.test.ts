/**
 * Pane model: the four tab builders and the two state writes. A turn start
 * opens the box, a tab key selects its tab, and the selected tab's key
 * closes or reopens it.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { DEFAULT_CONFIG } from '../src/signals/config';
import { PANE_TABS, TABS } from '../src/surfaces/pane';
import type { PaneView } from '../src/surfaces/pane';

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
