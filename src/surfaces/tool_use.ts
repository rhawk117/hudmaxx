// oxlint-disable max-lines -- the pure row builders and the hook share one module; a split needs a new file outside this task
/**
 * Tool use surface: in the detailed transcript, puts a row above the engine's
 * own drawing of each tool call, with the tool's glyph in the tool's colour,
 * the tool name, its target and a mark for failed, interrupted, running or
 * done. The compact row is drawn here too: the tool icon (a twinkle while the
 * call runs), name, target and a mark; an Agent call shows the subagent's
 * face, a bar in its type's colour, its name and the description. The result
 * block under the row is the engine's own component and is not touched. The
 * row of the call a permission prompt waits for gets the explainer box below.
 */
import type {
    ElementTable,
    EngineInterface,
    On,
    RenderElement,
    ResolveInput,
} from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { createState } from '../adapter/state';
import type { HudState as State } from '../adapter/state';
import { createUi } from '../adapter/ui';
import type { Ui } from '../adapter/ui';
import { faceFor } from '../palette/faces';
import { MARKS, statusGlyph, toolGlyph } from '../palette/glyphs';
import type { GlyphSet } from '../palette/glyphs';
import { resolveTheme } from '../palette/themes';
import type { Theme } from '../palette/themes';
import { twinkle } from '../render/animate';
import { fitSegments } from '../render/layout';
import type { Cell } from '../render/layout';
import { displayWidth, truncate } from '../render/width';
import type { HudConfig } from '../signals/config';
import { toolTarget } from '../signals/tool_target';
import { agentTypeRole } from './agent_row';
import { holdsPending, permissionBox } from './permission_box';
import type { PendingCall } from './permission_box';

const CELL_GAP = ' ';
const TARGET_COLUMNS = 80;
const FALLBACK_COLUMNS = 80;
const MIN_TARGET_COLUMNS = 8;
const PRIORITY = {
    glyph: 4,
    name: 4,
    target: 2,
    mark: 3,
    agentCore: 9,
    prefix: 5,
} as const;
const AGENT_BAR = '▍';
const AGENT_TOOL = 'Agent';
const DEFAULT_AGENT_TYPE = 'general-purpose';
const PLUGIN_SEPARATOR = ':';

export interface ToolUseProps {
    tool: string;
    input: unknown;
    isRunning: boolean;
    isErrored: boolean;
    isInterrupted: boolean;
}

type MarkStatus = 'failed' | 'running' | 'ok' | 'interrupted';

function statusOf(props: ToolUseProps): MarkStatus {
    if (props.isInterrupted) {
        return 'interrupted';
    }
    if (props.isErrored) {
        return 'failed';
    }
    return props.isRunning ? 'running' : 'ok';
}

function markCell(props: ToolUseProps, glyphs: GlyphSet): RowCell {
    const status = statusOf(props);
    if (status === 'interrupted') {
        return {
            text: MARKS.interrupted,
            priority: PRIORITY.mark,
            role: 'warn',
        };
    }
    const roles = { failed: 'bad', running: 'warn', ok: 'ok' } as const;
    return {
        text: statusGlyph(status, glyphs),
        priority: PRIORITY.mark,
        role: roles[status],
    };
}

/**
 * The cells of the expanded row, cut to the window like the compact row: the
 * target is shortened first, then whole cells go lowest priority first.
 */
export function toolUseCells(
    props: ToolUseProps,
    glyphs: GlyphSet,
    columns: number = FALLBACK_COLUMNS,
): RowCell[] {
    const look = toolGlyph(props.tool, glyphs);
    const cells: RowCell[] = [
        { text: look.glyph, priority: PRIORITY.glyph, role: look.role },
        { text: props.tool, priority: PRIORITY.name, role: look.role },
    ];
    const target = toolTarget(props.tool, props.input, TARGET_COLUMNS);
    if (target !== '') {
        cells.push({
            text: target,
            priority: PRIORITY.target,
            role: 'text',
            flexible: true,
        });
    }
    cells.push(markCell(props, glyphs));
    return fitSegments(fitFlexible(cells, columns), columns, ' ');
}

export interface AgentLook {
    model: string;
    type: string;
}

export interface StandaloneView {
    props: ToolUseProps;
    glyphs: GlyphSet;
    frame: number;
    agent: AgentLook | null;
}

export interface RowCell extends Cell {
    /** Drawn right after the cell before it, with no gap. */
    glued?: boolean;
    /** The one cell that is cut to fit the rest of the row. */
    flexible?: boolean;
}

type Fields = Readonly<Record<string, unknown>>;

function inputText(input: unknown, key: string): string {
    if (typeof input !== 'object' || input === null) {
        return '';
    }
    const value = (input as Fields)[key];
    return typeof value === 'string' ? value : '';
}

export function agentTypeOf(input: unknown, known: string | null): string {
    const given = inputText(input, 'subagent_type');
    if (given !== '') {
        return given;
    }
    return known ?? DEFAULT_AGENT_TYPE;
}

function splitPlugin(name: string): { prefix: string; base: string } {
    const cut = name.lastIndexOf(PLUGIN_SEPARATOR);
    return { prefix: name.slice(0, cut + 1), base: name.slice(cut + 1) };
}

function statusCell(view: StandaloneView): RowCell | null {
    if (view.props.isRunning && !view.props.isErrored) {
        return null;
    }
    return markCell(view.props, view.glyphs);
}

function agentCells(view: StandaloneView, agent: AgentLook): RowCell[] {
    const { input } = view.props;
    const face = faceFor(agent.model, null, view.glyphs);
    const named = inputText(input, 'name');
    const { prefix, base } = splitPlugin(named === '' ? agent.type : named);
    const cells: RowCell[] = [
        { text: face.icon, priority: PRIORITY.agentCore, role: face.hue },
        {
            text: AGENT_BAR,
            priority: PRIORITY.agentCore,
            role: agentTypeRole(agent.type),
        },
    ];
    if (prefix !== '') {
        cells.push({ text: prefix, priority: PRIORITY.prefix, role: 'dim' });
    }
    cells.push({
        text: base,
        priority: PRIORITY.agentCore,
        role: 'text',
        glued: prefix !== '',
    });
    const description = inputText(input, 'description');
    if (description !== '') {
        cells.push({
            text: description,
            priority: PRIORITY.target,
            role: 'text',
            flexible: true,
        });
    }
    return cells;
}

function plainCells(view: StandaloneView): RowCell[] {
    const { props } = view;
    const look = toolGlyph(props.tool, view.glyphs);
    const running = props.isRunning && !props.isErrored;
    const cells: RowCell[] = [
        {
            text: running ? twinkle(view.frame) : look.glyph,
            priority: PRIORITY.glyph,
            role: running ? 'warn' : look.role,
            bold: props.tool === 'Bash',
        },
        { text: props.tool, priority: PRIORITY.name, role: look.role },
    ];
    const target = toolTarget(props.tool, props.input, TARGET_COLUMNS);
    if (target !== '') {
        cells.push({
            text: target,
            priority: PRIORITY.target,
            role: 'text',
            flexible: true,
        });
    }
    return cells;
}

function cellsWidth(cells: readonly RowCell[]): number {
    let total = 0;
    for (const [index, cell] of cells.entries()) {
        const gap = index === 0 || cell.glued === true ? 0 : 1;
        total += gap + displayWidth(cell.text);
    }
    return total;
}

function fitFlexible(cells: readonly RowCell[], columns: number): RowCell[] {
    const index = cells.findIndex((cell) => cell.flexible === true);
    const flex = cells[index];
    if (flex === undefined) {
        return [...cells];
    }
    const rest = cells.filter((cell) => cell !== flex);
    const room = columns - cellsWidth(rest) - 1;
    if (room < MIN_TARGET_COLUMNS) {
        return rest;
    }
    return cells.map((cell) =>
        cell === flex ? { ...cell, text: truncate(cell.text, room) } : cell,
    );
}

/**
 * The cells of a standalone row, in order, cut to the width: the target (or
 * the Agent description) is shortened first, then whole cells go lowest
 * priority first.
 */
export function standaloneCells(
    view: StandaloneView,
    columns: number,
): RowCell[] {
    const lead =
        view.agent === null ? plainCells(view) : agentCells(view, view.agent);
    const mark = statusCell(view);
    const all = mark === null ? lead : [...lead, mark];
    return fitSegments(fitFlexible(all, columns), columns, ' ');
}

export interface PendingBoxArgs {
    ui: Ui;
    state: State;
    clock: Clock;
    e: ResolveInput;
    theme: Theme;
    columns: number;
    calls: readonly PendingCall[];
    glyphs: GlyphSet;
}

/**
 * The explainer box for the open permission prompt when one of the calls is
 * the one it waits for, otherwise null. Reads state and the clock only.
 */
export async function pendingBox(
    args: PendingBoxArgs,
): Promise<RenderElement | null> {
    const { ui, state, clock, e, theme, columns, calls, glyphs } = args;
    const { pending } = await state.permission.get();
    if (pending?.open !== true || !holdsPending(pending, calls)) {
        return null;
    }
    const now = await clock.now();
    return permissionBox({
        ui,
        e,
        view: { ...pending, now, glyphs },
        theme,
        columns,
    });
}

function createDeps($: EngineInterface): {
    ui: Ui;
    state: State;
    clock: Clock;
} {
    return { ui: createUi($), state: createState($), clock: createClock($) };
}

interface ViewArgs {
    state: State;
    props: ToolUseProps;
    spawnId: string;
    glyphs: GlyphSet;
}

async function standaloneView(args: ViewArgs): Promise<StandaloneView> {
    const { state, props, spawnId, glyphs } = args;
    const frame = props.isRunning ? (await state.frame.get()).n : 0;
    if (props.tool !== AGENT_TOOL) {
        return { props, glyphs, frame, agent: null };
    }
    const agents = await state.agents.get();
    const facts = agents.find((agent) => agent.spawnId === spawnId);
    const agent = {
        model: facts?.model ?? '',
        type: agentTypeOf(props.input, facts?.type ?? null),
    };
    return { props, glyphs, frame, agent };
}

function standaloneRow(
    table: ElementTable,
    cells: readonly Cell[],
    theme: Theme,
): RenderElement {
    const children = cells.map((cell, index) => {
        const glued = (cell as RowCell).glued === true;
        const lead = index === 0 || glued ? '' : CELL_GAP;
        const props: Parameters<typeof table.Text>[0] = {
            children: [`${lead}${cell.text}`],
            color: theme.colors[cell.role],
            wrap: 'truncate-end',
        };
        if (cell.bold === true) {
            props.weight = 'bold';
        }
        return table.Text(props);
    });
    return table.Box({ flexDirection: 'row', children });
}

export function registerToolUse(on: On, config: HudConfig): void {
    on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
        if (e.props.isExpanded !== true) {
            const { ui, state, clock } = createDeps($);
            const theme = resolveTheme(config.theme);
            const calls = [e.props];
            const columns = e.viewport?.columns ?? FALLBACK_COLUMNS;
            const box = await pendingBox({
                ui,
                state,
                clock,
                e,
                theme,
                columns,
                calls,
                glyphs: config.glyphs,
            });
            const view = await standaloneView({
                state,
                props: e.props,
                spawnId: e.props.tool_use_id,
                glyphs: config.glyphs,
            });
            const cells = standaloneCells(view, columns);
            const row = standaloneRow(ui.elements(e), cells, theme);
            if (box === null) {
                return row;
            }
            return ui.elements(e).Box({
                flexDirection: 'column',
                children: [row, box],
            });
        }
        const ui = createUi($);
        const theme = resolveTheme(config.theme);
        const columns = e.viewport?.columns ?? FALLBACK_COLUMNS;
        const cells = toolUseCells(e.props, config.glyphs, columns);
        const table = ui.elements(e);
        const engine = await next(e);
        return table.Box({
            flexDirection: 'column',
            children: [standaloneRow(table, cells, theme), engine],
        });
    });
}
