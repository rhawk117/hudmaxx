/**
 * Pane surface: opens the tabbed hudmaxx pane when a turn starts and draws
 * it. A first row of four tab buttons switches the visible tab; each tab is a
 * builder in TABS, placeholders until the tab tasks land. The render hook
 * only reads state; the tab write happens in the button press handler.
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
import type { GlyphSet } from '../../palette/glyphs';
import { resolveTheme } from '../../palette/themes';
import type { Theme } from '../../palette/themes';
import type { Cell } from '../../render/layout';
import type { HudConfig } from '../../signals/config';

import { agentsTab } from './tab_agents';
import { cacheTab } from './tab_cache';
import { toolsTab } from './tab_tools';

const PANE_ID = 'hudmaxx';
const PANE_TITLE = 'hudmaxx';
const FIRST_OPEN_COLUMNS = 144;
const REOPEN_COLUMNS = 110;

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

function placeholder(name: string): TabBuilder {
    return () => [[{ text: name, priority: 1, role: 'dim' }]];
}

export const TABS: Record<PaneTab, TabBuilder> = {
    tools: toolsTab,
    cache: cacheTab,
    agents: agentsTab,
    limits: placeholder('limits'),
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

export function registerPane(on: On, config: HudConfig): void {
    on('ui.render', { component: 'Pane', requestId: PANE_ID }, async ($, e) => {
        const deps = createDeps($);
        const view = await readView(deps, config);
        const table = deps.ui.elements(e);
        const buttons = PANE_TABS.map((info) =>
            table.Button({
                key: info.key,
                label: `${info.key} ${info.label}`,
                hotkey: info.key,
                variant: info.tab === view.pane.tab ? 'primary' : undefined,
                onPress: () => showTab(deps, info.tab),
            }),
        );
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
        const tabRow = table.Box({
            flexDirection: 'row',
            columnGap: 2,
            children: buttons,
        });
        return table.Box({
            flexDirection: 'column',
            children: [tabRow, ...rows],
        });
    });
}
