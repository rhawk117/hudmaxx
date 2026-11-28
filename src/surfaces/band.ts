/**
 * Band surface: one row above the prompt. On the left the turn, the elapsed
 * time, what the primary agent does now and one summary per agent; at the
 * right edge the health grade as a badge with its reason. The render hook
 * only reads state and builds the tree. When the row is too narrow the
 * agent summaries drop first, then the target is shortened.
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
    ToolCall,
    TurnState,
} from '../adapter/state';
import { createUi } from '../adapter/ui';
import type { Ui } from '../adapter/ui';
import { MARKS, toolGlyph } from '../palette/glyphs';
import type { GlyphSet } from '../palette/glyphs';
import { resolveTheme } from '../palette/themes';
import type { Theme } from '../palette/themes';
import { formatDuration } from '../render/format';
import { fitRow, groupCells, withTail } from '../render/groups';
import type { Group } from '../render/groups';
import { displayWidth, truncate } from '../render/width';
import { aboveRow } from './usage_row';
import type { Cell } from '../render/layout';
import type { HudConfig } from '../signals/config';
import { primaryActivity } from '../signals/activity';
import { summarizeCache } from '../signals/cache';
import { gradeHealth } from '../signals/health';
import type { HealthInput } from '../signals/health';
import { FIVE_HOUR_MS, SEVEN_DAY_MS, computePace } from '../signals/pace';
import type { Pace } from '../signals/pace';
import { agentTypeRole } from './agent_row';
import { PANE_TABS, tabKeys } from './pane';
import { toolsBoxTree } from './tools_box';

const COLUMN_GAP = 2;
const HOTKEY_SEPARATOR = ': ';

const FIVE_HOUR = 'five_hour';
const SEVEN_DAY = 'seven_day';
const GROUP_GAP_WIDTH = 3;
const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;

const PRIORITY = {
    badge: 5,
    turn: 4,
    elapsed: 3,
    activity: 2,
    agent: 1,
} as const;

const MAX_AGENT_CELLS = 3;
const TARGET_COLUMNS = 24;
const PAD = 2;
const MIN_TARGET = 8;
const TARGET_STEP = 4;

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

function createDeps($: EngineInterface): {
    state: State;
    ui: Ui;
    clock: Clock;
} {
    return { state: createState($), ui: createUi($), clock: createClock($) };
}

function turnCell(view: BandView): Cell {
    const text = `${MARKS.turn} turn ${String(view.turn.number)}`;
    return { text, priority: PRIORITY.turn, role: 'text' };
}

function elapsedCell(view: BandView): Cell {
    const { turn, now } = view;
    const running = turn.isRunning && turn.startedAt !== null;
    const ms = running ? now - (turn.startedAt ?? now) : (turn.lastWallMs ?? 0);
    const seconds = Math.floor(Math.max(0, ms) / MS_PER_SECOND);
    const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
    const rest = String(seconds % SECONDS_PER_MINUTE).padStart(PAD, '0');
    const text = `${String(minutes)}:${rest}`;
    return { text, priority: PRIORITY.elapsed, role: 'dim' };
}

function newestRunning(feed: readonly ToolCall[]): ToolCall | null {
    const running = feed.filter(
        (call) => call.status === 'running' && call.agentId === null,
    );
    return running.sort((a, b) => b.at - a.at)[0] ?? null;
}

function activityCell(view: BandView, targetColumns: number): Cell {
    const call = newestRunning(view.tools.feed);
    if (call !== null) {
        const look = toolGlyph(call.tool, view.glyphs);
        const target = truncate(call.target, targetColumns);
        const text = `now ${look.glyph} ${call.tool} ${target}`.trimEnd();
        return { text, priority: PRIORITY.activity, role: look.role };
    }
    const running = view.agents.filter((agent) => agent.endedAt === null);
    const activity = primaryActivity(view.step.phase, view.tools.feed, {
        isTurnRunning: view.turn.isRunning,
        runningAgents: running.length,
    });
    return {
        text: `now ${activity.label}`,
        priority: PRIORITY.activity,
        role: activity.kind === 'idle' ? 'dim' : 'text',
    };
}

function agentCell(view: BandView, agent: AgentFacts): Cell {
    const glyph = toolGlyph('Agent', view.glyphs).glyph;
    let doing = 'done';
    if (agent.endedAt === null) {
        const tool = agent.currentTool ?? '';
        const target = truncate(agent.currentTarget ?? tool, TARGET_COLUMNS);
        doing =
            tool === ''
                ? 'working'
                : `${toolGlyph(tool, view.glyphs).glyph} ${target}`;
    }
    return {
        text: `${glyph} ${agent.name} ${doing}`,
        priority: PRIORITY.agent,
        role: agentTypeRole(agent.type),
    };
}

function agentCells(view: BandView): Cell[] {
    const since = view.turn.startedAt ?? Number.POSITIVE_INFINITY;
    const running = view.agents.filter((agent) => agent.endedAt === null);
    const done = view.agents.filter((agent) => (agent.endedAt ?? -1) >= since);
    const shown = [
        ...running.sort((a, b) => b.startedAt - a.startedAt),
        ...done.sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0)),
    ];
    const cells = shown
        .slice(0, MAX_AGENT_CELLS)
        .map((agent) => agentCell(view, agent));
    const hidden = shown.length - cells.length;
    if (hidden > 0) {
        const text = `+${String(hidden)}`;
        cells.push({ text, priority: PRIORITY.agent, role: 'dim' });
    }
    const call = newestRunning(view.tools.feed);
    if (call !== null) {
        const elapsed = formatDuration(Math.max(0, view.now - call.at));
        const text = `main ${MARKS.running} ${elapsed}`;
        cells.unshift({ text, priority: PRIORITY.agent, role: 'text' });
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

function healthTail(view: BandView): Cell[][] {
    const health = gradeHealth(healthInput(view), view.config.thresholds);
    const priority = PRIORITY.badge;
    const badge: Cell[] = [
        { text: 'health [', priority, role: 'dim' },
        { text: health.grade, priority, role: `grade${health.grade}` },
        { text: ']', priority, role: 'dim' },
    ];
    if (health.reason === '' || health.grade === 'A') {
        return [badge];
    }
    const reason: Cell = { text: ` ${health.reason}`, priority, role: 'dim' };
    return [[...badge, reason], badge];
}

function hasActivity(cells: readonly Cell[]): boolean {
    return cells.some((cell) => cell.priority === PRIORITY.activity);
}

function fitHead(view: BandView, room: number): Cell[] {
    let head: Cell[] = [];
    let target = TARGET_COLUMNS;
    while (target >= MIN_TARGET) {
        const lead: Group = {
            cells: [
                turnCell(view),
                elapsedCell(view),
                activityCell(view, target),
            ],
            priority: PRIORITY.turn,
        };
        const agents: Group = {
            cells: agentCells(view),
            priority: PRIORITY.agent,
        };
        head = groupCells(fitRow([lead, agents], room));
        if (hasActivity(head)) {
            break;
        }
        target -= TARGET_STEP;
    }
    return head;
}

export function bandCells(view: BandView, columns: number): Cell[] {
    const tails = healthTail(view);
    let row: Cell[] = [];
    for (const tail of tails) {
        const width = displayWidth(tail.map((cell) => cell.text).join(''));
        const head = fitHead(view, columns - width - GROUP_GAP_WIDTH);
        row = withTail(head, tail, columns);
        if (hasActivity(head)) {
            break;
        }
    }
    return row;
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
        const pane = await state.pane.get();
        const cells = bandCells(view, bandWidth(e.props.bodyColumns));
        const table = ui.elements(e);
        const line = table.Box({
            flexDirection: 'row',
            children: cells.map((cell) =>
                table.Text({
                    children: [cell.text],
                    color: view.theme.colors[cell.role],
                    wrap: 'truncate-end',
                    inverse: cell.role.startsWith('grade'),
                }),
            ),
        });
        const band = table.Box({
            flexDirection: 'row',
            columnGap: COLUMN_GAP,
            children: [line, ...tabKeys(table, state)],
        });
        const box = toolsBoxTree(ui, e, {
            ...view,
            pane,
            columns: e.props.bodyColumns,
        });
        const below = table.Box({
            flexDirection: 'column',
            children: box === null ? [band] : [box, band],
        });
        return aboveRow(table, { view, columns: e.props.bodyColumns }, below);
    });
}
