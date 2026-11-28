/**
 * Pane surface: opens the tabbed hudmaxx pane when a turn starts and draws
 * it. The first body row is a header: the title at the left, a rule, then four
 * tabs at the right end; each tab is a builder in TABS. The selected tab is an
 * accent bold Text, the others dim plain Buttons, or bare digits when the row
 * is narrow. The engine draws the frame, so the body carries no box. The
 * render hook only reads state; the tab write happens in the press handler.
 */
import type { EngineInterface, On } from 'claude-code';

import { createClock } from '../../adapter/clock';
import type { Clock } from '../../adapter/clock';
import { createState } from '../../adapter/state';
import type {
    AgentFacts,
    HudState as State,
    MeasureState,
    PaneState,
    StepState,
    ToolsState,
} from '../../adapter/state';
import { createUi } from '../../adapter/ui';
import type { Ui } from '../../adapter/ui';
import { MARKS } from '../../palette/glyphs';
import type { GlyphSet } from '../../palette/glyphs';
import { resolveTheme } from '../../palette/themes';
import type { Theme } from '../../palette/themes';
import { ruleLine } from '../../render/frame';
import type { Cell } from '../../render/layout';
import { displayWidth, truncate } from '../../render/width';
import type { HudConfig } from '../../signals/config';

import { agentsTab } from './tab_agents';
import { cacheTab } from './tab_cache';
import { limitsTab } from './tab_limits';
import { toolsTab } from './tab_tools';

const PANE_ID = 'hudmaxx';
const PANE_TITLE = 'hudmaxx';
const FIRST_OPEN_COLUMNS = 144;
const REOPEN_COLUMNS = 110;
const TAB_GAP = 2;
const MIN_RULE = 2;
const HEADER_SPACES = 2;

export type TabMode = 'full' | 'compact';
const TOOLS_TITLE = `tools ${MARKS.dot} live ${MARKS.dot} all agents`;

export type PaneTab = 'tools' | 'cache' | 'agents' | 'limits';

export interface PaneTabInfo {
    tab: PaneTab;
    key: string;
    label: string;
}

export const PANE_TABS: readonly PaneTabInfo[] = [
    { tab: 'tools', key: '1', label: 'Tools' },
    { tab: 'cache', key: '2', label: 'Cache' },
    { tab: 'agents', key: '3', label: 'Agents' },
    { tab: 'limits', key: '4', label: 'Limits' },
];

export interface PaneView {
    tools: ToolsState;
    step: StepState;
    agents: AgentFacts[];
    measure: MeasureState;
    pane: PaneState;
    config: HudConfig;
    theme: Theme;
    glyphs: GlyphSet;
    now: number;
}

export type TabBuilder = (
    view: PaneView,
    columns: number,
    rows: number,
) => Cell[][];

interface PaneDeps {
    state: State;
    ui: Ui;
    clock: Clock;
}

function createDeps($: EngineInterface): PaneDeps {
    return {
        state: createState($),
        ui: createUi($),
        clock: createClock($),
    };
}

export const TABS: Record<PaneTab, TabBuilder> = {
    tools: toolsTab,
    cache: cacheTab,
    agents: agentsTab,
    limits: limitsTab,
};

async function openPane(deps: Pick<PaneDeps, 'state' | 'ui'>): Promise<void> {
    const before = await deps.state.pane.get();
    const result = await deps.ui.openPane({ id: PANE_ID, title: PANE_TITLE });
    await deps.state.pane.update((current) => ({
        ...current,
        isOpen: true,
        isPlaced: result.isPlaced,
    }));
    if (!result.isPlaced) {
        const floor =
            before.isPlaced === null ? FIRST_OPEN_COLUMNS : REOPEN_COLUMNS;
        deps.ui.toast(
            `The tools pane needs a wider terminal (${String(floor)} columns).`,
        );
    }
}

export async function showTab(
    deps: { state: State; ui: Ui },
    tab: PaneTab,
): Promise<void> {
    await deps.state.pane.update((current) => ({ ...current, tab }));
    const { isOpen } = await deps.state.pane.get();
    if (!isOpen) {
        await openPane(deps);
    }
}

export async function openPaneOnTurnStart($: EngineInterface): Promise<void> {
    try {
        const deps = createDeps($);
        const { isOpen } = await deps.state.pane.get();
        if (!isOpen) {
            await openPane(deps);
        }
    } catch {
        // NOTE:: a pane that cannot open must never break a turn.
    }
}

async function readView(deps: PaneDeps, config: HudConfig): Promise<PaneView> {
    const { state, clock } = deps;
    return {
        tools: await state.tools.get(),
        step: await state.step.get(),
        agents: await state.agents.get(),
        measure: await state.measure.get(),
        pane: await state.pane.get(),
        config,
        theme: resolveTheme(config.theme),
        glyphs: config.glyphs,
        now: await clock.now(),
    };
}

export interface HeaderLayout {
    title: string;
    rule: string;
    mode: TabMode;
}

function tabText(info: PaneTabInfo, mode: TabMode): string {
    if (mode === 'compact') {
        return info.key;
    }
    return `${info.key}: ${info.label}`;
}

export function tabsWidth(mode: TabMode): number {
    const widths = PANE_TABS.map((info) => {
        return displayWidth(tabText(info, mode));
    });
    const total = widths.reduce((sum, width) => sum + width, 0);
    return total + TAB_GAP * (PANE_TABS.length - 1);
}

function paneTitle(tab: PaneTab): string {
    if (tab === 'tools') {
        return TOOLS_TITLE;
    }
    return shortTitle(tab);
}

function shortTitle(tab: PaneTab): string {
    return (
        PANE_TABS.find((info) => info.tab === tab)?.label.toLowerCase() ?? tab
    );
}

function fits(title: string, mode: TabMode, columns: number): boolean {
    const used =
        displayWidth(title) + MIN_RULE + HEADER_SPACES + tabsWidth(mode);
    return used <= columns;
}

function pickForm(tab: PaneTab, columns: number): [string, TabMode] {
    const long = paneTitle(tab);
    const short = shortTitle(tab);
    if (fits(long, 'full', columns)) {
        return [long, 'full'];
    }
    if (fits(short, 'full', columns)) {
        return [short, 'full'];
    }
    return [short, 'compact'];
}

/**
 * Sizes the header so title, rule and tabs add up to exactly `columns`. The
 * title falls back to the tab's name first; only then do the tab labels
 * shrink to their digits, and the title is cut last.
 */
export function headerLayout(tab: PaneTab, columns: number): HeaderLayout {
    const [title, mode] = pickForm(tab, columns);
    const room = Math.max(
        0,
        columns - tabsWidth(mode) - MIN_RULE - HEADER_SPACES,
    );
    const shown = truncate(title, room);
    const fill =
        columns - tabsWidth(mode) - displayWidth(shown) - HEADER_SPACES;
    const rule = ruleLine(Math.max(0, fill)).at(0)?.text ?? '';
    return { title: shown, rule, mode };
}

export function registerPane(on: On, config: HudConfig): void {
    on('ui.render', { component: 'Pane', requestId: PANE_ID }, async ($, e) => {
        const deps = createDeps($);
        const view = await readView(deps, config);
        const table = deps.ui.elements(e);
        const layout = headerLayout(view.pane.tab, e.props.bodyColumns);
        const buttons = PANE_TABS.map((info) => {
            const text = tabText(info, layout.mode);
            if (info.tab === view.pane.tab) {
                return table.Text({
                    color: view.theme.colors.accent,
                    weight: 'bold',
                    children: [text],
                });
            }
            if (layout.mode === 'compact') {
                return table.Text({
                    dimColor: true,
                    children: [text],
                });
            }
            return table.Button({
                key: info.key,
                label: info.label,
                hotkey: info.key,
                plain: true,
                dimColor: true,
                onPress: () => showTab(deps, info.tab),
            });
        });
        const rows = TABS[view.pane.tab](
            view,
            e.props.bodyColumns,
            e.props.scroll.bodyRows,
        ).map((cells) => {
            const spans = cells.map((cell) => ({
                text: cell.text,
                color: view.theme.colors[cell.role],
            }));
            return deps.ui.line(e, spans);
        });
        const heading = deps.ui.line(e, [
            { text: `${layout.title} `, color: view.theme.colors.text },
            { text: `${layout.rule} `, color: view.theme.colors.border },
        ]);
        const header = table.Box({
            flexDirection: 'row',
            children: [
                heading,
                table.Box({
                    flexDirection: 'row',
                    columnGap: TAB_GAP,
                    children: buttons,
                }),
            ],
        });
        return table.Box({
            flexDirection: 'column',
            children: [header, ...rows],
        });
    });
}
