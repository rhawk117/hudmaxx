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
    MeasureState,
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
import { displayWidth, truncate } from '../render/width';
import type { Cell } from '../render/layout';
import type { HudConfig } from '../signals/config';
import { primaryActivity } from '../signals/activity';
import { summarizeCache } from '../signals/cache';
import { gradeHealth } from '../signals/health';
import type { HealthInput } from '../signals/health';
import { FIVE_HOUR_MS, SEVEN_DAY_MS, computePace } from '../signals/pace';
import type { Pace } from '../signals/pace';
import { agentTypeRole } from './agent_row';
import { PANE_TABS, showTab } from './pane/index';

const SEPARATOR = '  ';
const COLUMN_GAP = 2;
const HOTKEY_SEPARATOR = ': ';

const FIVE_HOUR = 'five_hour';
const SEVEN_DAY = 'seven_day';

const PRIORITY = {
    grade: 6,
    reason: 5,
    turn: 4,
    elapsed: 3,
    activity: 2,
    agent: 1,
} as const;

const MAX_AGENT_CELLS = 3;
const TARGET_COLUMNS = 24;

const ACTIVITY_ROLES = {
    idle: 'dim',
    thinking: 'accent',
    writing: 'text',
    tool: 'warn',
    waiting: 'accent',
} as const;

export interface BandView {
    turn: TurnState;
    step: StepState;
    tools: ToolsState;
    measure: MeasureState;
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
    const runningAgents = view.agents.filter(
        (agent) => agent.endedAt === null,
    ).length;
    const activity = primaryActivity(view.step.phase, view.tools.feed, {
        isTurnRunning: view.turn.isRunning,
        runningAgents,
    });
    const role = ACTIVITY_ROLES[activity.kind];
    return [{ text: activity.label, priority: PRIORITY.activity, role }];
}

function agentText(agent: AgentFacts): string {
    if (agent.currentTool === null) {
        return agent.name;
    }
    const action = [agent.currentTool];
    if (agent.currentTarget !== null) {
        action.push(truncate(agent.currentTarget, TARGET_COLUMNS));
    }
    return `${agent.name}: ${action.join(' ')}`;
}

function agentCells(view: BandView): Cell[] {
    const running = view.agents
        .filter((agent) => agent.endedAt === null)
        .sort((a, b) => b.startedAt - a.startedAt);
    const cells: Cell[] = running.slice(0, MAX_AGENT_CELLS).map((agent) => ({
        text: agentText(agent),
        priority: PRIORITY.agent,
        role: agentTypeRole(agent.type),
    }));
    const hidden = running.length - cells.length;
    if (hidden > 0) {
        cells.push({
            text: `+${String(hidden)}`,
            priority: PRIORITY.agent,
            role: 'dim',
        });
    }
    return cells;
}

function paceFor(view: BandView, kind: string, windowMs: number): Pace | null {
    const limit = view.measure.limits.find((entry) => entry.kind === kind);
    return computePace(limit ?? null, windowMs, view.now);
}

export function healthInput(view: BandView): HealthInput {
    const cache = summarizeCache(view.step.requests, view.now);
    const window = view.config.thresholds.cacheMissWindow;
    const recent = view.step.requests
        .filter((request) => request.agentId === null)
        .slice(-window);
    const since = recent[0]?.at ?? Number.POSITIVE_INFINITY;
    const paces = [
        paceFor(view, FIVE_HOUR, FIVE_HOUR_MS),
        paceFor(view, SEVEN_DAY, SEVEN_DAY_MS),
    ];
    return {
        contextPercent: view.measure.contextPercent,
        isCacheCold: cache.msLeft === 0,
        recacheTokens: cache.recacheTokens,
        missesInWindow: cache.misses.filter((miss) => miss.at >= since).length,
        loop: view.tools.loop,
        paces: paces.filter((pace) => pace !== null),
    };
}

function gradeCell(view: BandView): Cell[] {
    const health = gradeHealth(healthInput(view), view.config.thresholds);
    const letter: Cell = {
        text: health.grade,
        priority: PRIORITY.grade,
        role: `grade${health.grade}`,
    };
    if (health.reason === '' || health.grade === 'A') {
        return [letter];
    }
    return [
        letter,
        { text: health.reason, priority: PRIORITY.reason, role: 'dim' },
    ];
}

const CELLS: readonly CellBuilder[] = [
    turnCell,
    gradeCell,
    elapsedCell,
    activityCell,
    agentCells,
];

export function bandCells(view: BandView, columns: number): Cell[] {
    const cells = CELLS.flatMap((builder) => builder(view));
    return fitSegments(cells, columns, SEPARATOR);
}

export function bandWidth(bodyColumns: number): number {
    const separator = displayWidth(HOTKEY_SEPARATOR);
    const labels = PANE_TABS.reduce(
        (sum, info) =>
            sum + displayWidth(info.key) + separator + displayWidth(info.label),
        0,
    );
    const gaps = PANE_TABS.length * COLUMN_GAP;
    return Math.max(0, bodyColumns - labels - gaps);
}

async function readView(
    state: State,
    clock: Clock,
    config: HudConfig,
): Promise<BandView> {
    const turn = await state.turn.get();
    const tick = await state.tick.get();
    const wallNow = await clock.now();
    const now = turn.isRunning && tick.at > 0 ? tick.at : wallNow;
    return {
        turn,
        step: await state.step.get(),
        tools: await state.tools.get(),
        measure: await state.measure.get(),
        agents: await state.agents.get(),
        permission: await state.permission.get(),
        config,
        theme: resolveTheme(config.theme),
        glyphs: config.glyphs,
        now,
    };
}

export function registerBand(on: On, config: HudConfig): void {
    on('ui.render', { component: 'AbovePrompt' }, async ($, e) => {
        const { state, ui, clock } = createDeps($);
        const view = await readView(state, clock, config);
        const cells = bandCells(view, bandWidth(e.props.bodyColumns));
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
            columnGap: COLUMN_GAP,
            children: [ui.oneLine(e, spans), ...keys],
        });
    });
}
