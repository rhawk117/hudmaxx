/**
 * Pane surface: a turn start opens the pane, four tab buttons switch the
 * visible tab by key, and a pane that cannot be placed sends one toast.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { DEFAULT_CONFIG } from '../src/signals/config';
import { displayWidth } from '../src/render/width';
import { PANE_TABS, TABS, headerLayout, tabsWidth } from '../src/surfaces/pane';
import type { PaneView } from '../src/surfaces/pane';

const REQUEST_ID = 'hudmaxx';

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

interface Seen {
    toasts: () => number;
    opens: () => number;
}

function stubOpen(on: On, outcome: 'placed' | 'narrow'): Seen {
    let toasts = 0;
    let opens = 0;
    mock.clock(on);
    on('turn.start', () => ({ turnId: 't1' }));
    on('ui.open', () => {
        opens += 1;
        if (outcome === 'placed') {
            return { value: { isPlaced: true } };
        }
        return { value: { isPlaced: false, reason: 'narrow' } };
    });
    on('ui.toast', () => {
        toasts += 1;
        return { value: undefined };
    });
    return { toasts: () => toasts, opens: () => opens };
}

describe('TABS', () => {
    test('one placeholder row per tab names the tab', () => {
        for (const { tab } of PANE_TABS) {
            if (tab === 'agents' || tab === 'limits') {
                continue;
            }
            const rows = TABS[tab](VIEW, 80, 10);
            expect(rows[0]?.[0]?.text).toBe(tab);
        }
    });
});

describe('headerLayout', () => {
    test('title, rule and tabs fill the body exactly at every width', () => {
        for (const columns of [80, 110, 144, 200]) {
            for (const { tab } of PANE_TABS) {
                const layout = headerLayout(tab, columns);
                const used =
                    displayWidth(layout.title) +
                    displayWidth(layout.rule) +
                    2 +
                    tabsWidth(layout.mode);
                expect(used).toBe(columns);
            }
        }
    });

    test('the labels shrink to digits before the title is cut', () => {
        const wide = headerLayout('tools', 80);
        expect(wide.mode).toBe('full');
        const narrow = headerLayout('tools', 50);
        expect(narrow.mode).toBe('compact');
        expect(narrow.title).toBe('tools · live · all agents');
        expect(headerLayout('tools', 30).title).not.toBe(
            'tools · live · all agents',
        );
    });
});

describe('registerPane', () => {
    test('a turn start opens the pane and the keys switch tabs', async ($, on) => {
        const seen = stubOpen(on, 'placed');
        await $.turn.start({ text: 'hi', turnId: 't1' });
        expect(seen.opens()).toBe(1);
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'Pane',
            requestId: REQUEST_ID,
            props: {
                title: 'hudmaxx',
                isFocused: true,
                bodyColumns: 100,
                placement: 'inline',
                scroll: { offset: 0, bodyRows: 20 },
                view: {},
            },
            viewport: { columns: 120, rows: 30 },
        });
        expect(m.find({ type: 'Button', text: '1: Tools' })).toBeDefined();
        for (const { key, tab } of [
            { key: '2', tab: 'cache' },
            { key: '3', tab: 'agents' },
            { key: '4', tab: '7d' },
            { key: '1', tab: 'tools' },
        ]) {
            await m.press({ key });
            expect(m.find({ type: 'Text', text: tab })).toBeDefined();
        }
        await m.drawn();
        await m.unmount();
    });

    test('a pane that cannot be placed sends one toast and does not throw', async ($, on) => {
        const seen = stubOpen(on, 'narrow');
        await $.turn.start({ text: 'hi', turnId: 't1' });
        expect(seen.opens()).toBe(1);
        expect(seen.toasts()).toBe(1);
        await $.turn.start({ text: 'again', turnId: 't2' });
        expect(seen.toasts()).toBe(1);
    });
});
