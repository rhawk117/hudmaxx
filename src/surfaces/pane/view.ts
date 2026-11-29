/**
 * Pane view types: the tab names, the state a tab reads and the builder shape
 * each tab follows. They live apart from index.ts so the tab modules can
 * import them without importing the module that imports the tabs.
 */
import type {
    AgentFacts,
    MeasureState,
    PaneState,
    StepState,
    ToolsState,
} from '../../adapter/state';
import type { GlyphSet } from '../../palette/glyphs';
import type { Theme } from '../../palette/themes';
import type { Cell } from '../../render/layout';
import type { HudConfig } from '../../signals/config';

export type PaneTab = 'tools' | 'cache' | 'agents' | 'limits';

export interface PaneTabInfo {
    tab: PaneTab;
    key: string;
    label: string;
}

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
