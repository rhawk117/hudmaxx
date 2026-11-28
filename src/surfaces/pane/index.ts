/**
 * Pane model: the four tabs of the tools box, their builders, the view they
 * read, the tab keys, and the two state writes. The first turn start of a session opens the box once; a tab key
 * selects its tab, and the selected tab's key closes or reopens the box. The
 * engine's docked pane is not used; the band surface draws the box.
 */
import type { ElementTable, EngineInterface, RenderElement } from 'claude-code';

import { createState } from '../../adapter/state';
import type {
    AgentFacts,
    HudState as State,
    MeasureState,
    PaneState,
    StepState,
    ToolsState,
} from '../../adapter/state';
import type { GlyphSet } from '../../palette/glyphs';
import type { Theme } from '../../palette/themes';
import type { Cell } from '../../render/layout';
import type { HudConfig } from '../../signals/config';

import { agentsTab } from './tab_agents';
import { cacheTab } from './tab_cache';
import { limitsTab } from './tab_limits';
import { toolsTab } from './tab_tools';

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

export const TABS: Record<PaneTab, TabBuilder> = {
    tools: toolsTab,
    cache: cacheTab,
    agents: agentsTab,
    limits: limitsTab,
};

export async function selectTab(
    state: Pick<State, 'pane'>,
    tab: PaneTab,
): Promise<void> {
    await state.pane.update((current) => {
        if (current.tab === tab && current.isOpen) {
            return { ...current, isOpen: false };
        }
        return { ...current, tab, isOpen: true };
    });
}

export function tabKeys(
    table: ElementTable,
    state: Pick<State, 'pane'>,
): RenderElement[] {
    return PANE_TABS.map((info) =>
        table.Button({
            key: info.key,
            label: info.label,
            hotkey: info.key,
            plain: true,
            dimColor: true,
            onPress: () => selectTab(state, info.tab),
        }),
    );
}

export async function openBoxOnTurnStart($: EngineInterface): Promise<void> {
    const state = createState($);
    await state.pane.update((current) => {
        if (current.isPlaced !== null) {
            return current;
        }
        return { ...current, isOpen: true, isPlaced: true };
    });
}
