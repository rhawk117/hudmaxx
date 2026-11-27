/**
 * Band surface: one row above the prompt with the turn number, the elapsed
 * time and what the primary agent is doing. The render hook only reads state
 * and builds the tree. Each cell is a small builder in CELLS, so later tasks
 * add theirs to the same row.
 */
import type { EngineInterface, On } from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { createState } from '../adapter/state';
import type {
    AgentFacts,
    HudState as State,
    PermissionState,
    StepState,
    ToolsState,
    TurnState,
} from '../adapter/state';
import { createUi } from '../adapter/ui';
import type { Ui } from '../adapter/ui';
import type { GlyphSet } from '../palette/glyphs';
import { resolveTheme } from '../palette/themes';
import type { Theme } from '../palette/themes';
import { formatDuration } from '../render/format';
import { fitSegments } from '../render/layout';
import type { Cell } from '../render/layout';
import type { HudConfig } from '../signals/config';
import { primaryActivity } from '../signals/activity';
import { PANE_TABS, showTab } from './pane/index';

const SEPARATOR = '  ';

const PRIORITY = {
    turn: 3,
    elapsed: 2,
    activity: 1,
} as const;

const ACTIVITY_ROLES = {
    idle: 'dim',
    thinking: 'accent',
    writing: 'text',
    tool: 'warn',
} as const;

export interface BandView {
    turn: TurnState;
    step: StepState;
    tools: ToolsState;
    agents: readonly AgentFacts[];
    permission: PermissionState;
    config: HudConfig;
    theme: Theme;
    glyphs: GlyphSet;
    now: number;
}

type CellBuilder = (view: BandView) => Cell[];

interface BandDeps {
    state: State;
    ui: Ui;
    clock: Clock;
}

function createDeps($: EngineInterface): BandDeps {
    return {
        state: createState($),
        ui: createUi($),
        clock: createClock($),
    };
}

function turnCell(view: BandView): Cell[] {
    const text = `turn ${String(view.turn.number)}`;
    return [{ text, priority: PRIORITY.turn, role: 'text' }];
}

function elapsedMs(turn: TurnState, now: number): number {
    if (turn.isRunning && turn.startedAt !== null) {
        return Math.max(0, now - turn.startedAt);
    }
    return turn.lastWallMs ?? 0;
}

function elapsedCell(view: BandView): Cell[] {
    const text = formatDuration(elapsedMs(view.turn, view.now));
    return [{ text, priority: PRIORITY.elapsed, role: 'dim' }];
}

function activityCell(view: BandView): Cell[] {
    const activity = primaryActivity(view.step.phase, view.tools.feed);
    const role = ACTIVITY_ROLES[activity.kind];
    return [{ text: activity.label, priority: PRIORITY.activity, role }];
}

const CELLS: readonly CellBuilder[] = [turnCell, elapsedCell, activityCell];

export function bandCells(view: BandView, columns: number): Cell[] {
    const cells = CELLS.flatMap((builder) => builder(view));
    return fitSegments(cells, columns, SEPARATOR);
}

async function readView(
    state: State,
    clock: Clock,
    config: HudConfig,
): Promise<BandView> {
    return {
        turn: await state.turn.get(),
        step: await state.step.get(),
        tools: await state.tools.get(),
        agents: await state.agents.get(),
        permission: await state.permission.get(),
        config,
        theme: resolveTheme(config.theme),
        glyphs: config.glyphs,
        now: await clock.now(),
    };
}

export function registerBand(on: On, config: HudConfig): void {
    on('ui.render', { component: 'AbovePrompt' }, async ($, e) => {
        const { state, ui, clock } = createDeps($);
        const view = await readView(state, clock, config);
        const cells = bandCells(view, e.props.bodyColumns);
        const spans = cells.map((cell, index) => {
            const separator = index > 0 ? SEPARATOR : '';
            return {
                text: separator + cell.text,
                color: view.theme.colors[cell.role],
            };
        });
        const table = ui.elements(e);
        const keys = PANE_TABS.map((info) =>
            table.Button({
                key: info.key,
                label: info.label,
                hotkey: info.key,
                plain: true,
                dimColor: true,
                onPress: () => showTab({ state, ui }, info.tab),
            }),
        );
        return table.Box({
            flexDirection: 'row',
            columnGap: 2,
            children: [ui.line(e, spans), ...keys],
        });
    });
}
