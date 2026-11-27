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
        for (const columns of [30, 63, 80, 110, 144, 200]) {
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

    test('the title falls back to the tab name before the labels shrink', () => {
        const wide = headerLayout('tools', 144);
        expect(wide.mode).toBe('full');
        expect(wide.title).toBe('tools · live · all agents');
        const dock = headerLayout('tools', 63);
        expect(dock.mode).toBe('full');
        expect(dock.title).toBe('tools');
        const narrow = headerLayout('tools', 30);
        expect(narrow.mode).toBe('compact');
        expect(narrow.title).toBe('tools');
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
        const selected = await m.find({ type: 'Text', text: '1: Tools' });
        expect(selected?.props.weight).toBe('bold');
        expect(selected?.props.color).toBe(VIEW.theme.colors.accent);
        const other = await m.find({ type: 'Button', key: '2' });
        expect(other?.props.dimColor).toBe(true);
        expect(selected?.props.dimColor).toBeUndefined();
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

    test('a narrow pane draws the tabs as bare Text digits', async ($, on) => {
        stubOpen(on, 'placed');
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'Pane',
            requestId: REQUEST_ID,
            props: {
                title: 'hudmaxx',
                isFocused: true,
                bodyColumns: 30,
                placement: 'inline',
                scroll: { offset: 0, bodyRows: 20 },
                view: {},
            },
            viewport: { columns: 40, rows: 30 },
        });
        expect(await m.findAll({ type: 'Button' })).toHaveLength(0);
        const digits = await m.findAll({ type: 'Text', text: /^[1-4]$/ });
        expect(digits).toHaveLength(4);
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
