/**
 * Tools box: the pane's tab content inside a bordered box. The top border
 * carries the tab's title at the left and the four tabs at the right, the
 * selected one as a badge; the rows between come from the tab builders, and
 * the Tools tab draws its own aligned table of the turn's last calls. Pure:
 * a view and a width in, rows of cells out, every row exactly `width` wide.
 */
import type { AgentFacts, ToolCall, TurnState } from '../adapter/state';
import type { Ui } from '../adapter/ui';
import type { HudState } from '../adapter/state';
import type { ResolveInput, RenderElement } from 'claude-code';
import { MARKS, statusGlyph, toolGlyph } from '../palette/glyphs';
import { TWINKLE_FRAMES } from '../palette/sparkle';
import type { ColorRole } from '../palette/themes';
import { formatDuration } from '../render/format';
import { plainBottom, tableRows } from '../render/frame';
import type { TableColumn } from '../render/frame';
import type { Cell } from '../render/layout';
import { displayWidth, truncate } from '../render/width';

import { agentTypeRole } from './agent_row';
import { boxTop, hiddenTabKeys } from './box_top';
import { TABS } from './pane';
import type { PaneView } from './pane';

const RUNNING_MARK = TWINKLE_FRAMES[0] ?? '';
const MAIN_AGENT = 'main';
const EMPTY_LABEL = 'no tool calls this turn';
const NO_DURATION = '-';
const LAST_CALLS = 6;
const BODY_ROWS = 10;
const GAP_WIDTH = 2;
const SIDE_WIDTH = 4;
const MIN_TARGET = 16;
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const SECOND_DIGITS = 2;
const GLYPH_WIDTH = 2;
const PRIORITY = 1;

const AGENT = 1;
const GLYPH = 2;
const TOOL = 3;
const TARGET = 4;
const RESULT = 5;
const DUR = 6;
const DROP_ORDER: readonly number[] = [DUR, RESULT, AGENT];

const COLUMNS: TableColumn[] = [
    { header: 'time', priority: 4, align: 'left' },
    { header: 'agent', priority: 3, align: 'left' },
    { header: '', priority: 6, align: 'left' },
    { header: 'tool', priority: 6, align: 'left' },
    { header: 'target', priority: 6, align: 'left' },
    { header: 'result', priority: 2, align: 'left' },
    { header: 'dur', priority: 1, align: 'right' },
    { header: '', priority: 6, align: 'left' },
];

export interface ToolsBoxView extends PaneView {
    turn: number;
}

export interface BoxSource extends Omit<ToolsBoxView, 'turn' | 'agents'> {
    state: Pick<HudState, 'pane'>;
    turn: TurnState;
    agents: readonly AgentFacts[];
    columns: number;
}

function cell(text: string, role: ColorRole): Cell {
    return { text, priority: PRIORITY, role };
}

function textOf(cells: readonly Cell[]): string {
    return cells.map((entry) => entry.text).join('');
}

function cellsWidth(cells: readonly Cell[]): number {
    return displayWidth(textOf(cells));
}

function formatElapsed(ms: number): string {
    const totalSeconds = Math.floor(Math.max(0, ms) / MS_PER_SECOND);
    const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
    const seconds = String(totalSeconds % SECONDS_PER_MINUTE);
    return `${String(minutes)}:${seconds.padStart(SECOND_DIGITS, '0')}`;
}

function turnCalls(feed: readonly ToolCall[], turn: number): ToolCall[] {
    return feed.filter((call) => call.turn === turn);
}

function agentOf(
    view: ToolsBoxView,
    call: ToolCall,
): { name: string; role: ColorRole } {
    const agent = view.agents.find((entry) => entry.id === call.agentId);
    if (agent === undefined) {
        return { name: MAIN_AGENT, role: agentTypeRole('general') };
    }
    return { name: agent.name, role: agentTypeRole(agent.type) };
}

function durationText(call: ToolCall, now: number): string {
    if (call.status === 'running') {
        return formatDuration(Math.max(0, now - call.at));
    }
    if (call.durationMs === null) {
        return NO_DURATION;
    }
    return formatDuration(call.durationMs);
}

function glyphCell(view: ToolsBoxView, call: ToolCall): Cell {
    if (call.status === 'running') {
        return cell(`${RUNNING_MARK} `, 'warn');
    }
    const glyph = toolGlyph(call.tool, view.glyphs);
    return cell(`${glyph.glyph} `, glyph.role);
}

function markCell(view: ToolsBoxView, call: ToolCall): Cell {
    if (call.status === 'running') {
        return cell('', 'dim');
    }
    const role: ColorRole = call.status === 'failed' ? 'bad' : 'ok';
    return cell(statusGlyph(call.status, view.glyphs), role);
}

function rawRow(view: ToolsBoxView, call: ToolCall, start: number): Cell[] {
    const agent = agentOf(view, call);
    const elapsed = call.sinceTurnMs ?? call.at - start;
    const glyph = toolGlyph(call.tool, view.glyphs);
    const result = call.status === 'running' ? 'running' : call.result;
    return [
        cell(formatElapsed(elapsed), 'dim'),
        cell(agent.name, agent.role),
        glyphCell(view, call),
        cell(call.tool, glyph.role),
        cell(call.target, 'text'),
        cell(result, 'dim'),
        cell(durationText(call, view.now), 'dim'),
        markCell(view, call),
    ];
}

function columnWidth(index: number, rows: readonly Cell[][]): number {
    let size = displayWidth(COLUMNS[index]?.header ?? '');
    for (const row of rows) {
        size = Math.max(size, displayWidth(row[index]?.text ?? ''));
    }
    return Math.max(size, index === GLYPH ? GLYPH_WIDTH : 0);
}

function targetRoom(
    rows: readonly Cell[][],
    inner: number,
    dropped: number,
): number {
    const gone = DROP_ORDER.slice(0, dropped);
    const kept = COLUMNS.map((_column, index) => index).filter(
        (index) => !gone.includes(index),
    );
    let used = GAP_WIDTH * (kept.length - 1);
    for (const index of kept) {
        if (index !== TARGET) {
            used += columnWidth(index, rows);
        }
    }
    return inner - used;
}

function targetWidth(rows: readonly Cell[][], inner: number): number {
    let room = 0;
    for (let dropped = 0; dropped <= DROP_ORDER.length; dropped += 1) {
        room = targetRoom(rows, inner, dropped);
        if (room >= MIN_TARGET) {
            return room;
        }
    }
    return Math.max(0, room);
}

function fitTarget(row: Cell[], room: number): Cell[] {
    return row.map((entry, index) => {
        if (index !== TARGET) {
            return entry;
        }
        return { ...entry, text: truncate(entry.text, room) };
    });
}

function toolIndent(header: readonly Cell[], first: readonly Cell[]): number {
    const at = header.findIndex(
        (entry) => entry.text.trim() === COLUMNS[TOOL]?.header,
    );
    if (at < 0) {
        return 0;
    }
    return cellsWidth(first.slice(0, at));
}

function errorRow(
    call: ToolCall,
    indent: number,
    inner: number,
): Cell[] | null {
    if (call.status !== 'failed' || call.error === null || call.error === '') {
        return null;
    }
    const text = truncate(
        `${MARKS.elbow} ${call.error}`,
        Math.max(0, inner - indent),
    );
    return [cell(' '.repeat(indent), 'dim'), cell(text, 'bad')];
}

function toolsRows(view: ToolsBoxView, inner: number): Cell[][] {
    const turn = turnCalls(view.tools.feed, view.turn);
    if (turn.length === 0) {
        return [[cell(EMPTY_LABEL, 'dim')]];
    }
    const start = Math.min(...turn.map((call) => call.at));
    const calls = turn.slice(-LAST_CALLS);
    const raw = calls.map((call) => rawRow(view, call, start));
    const room = targetWidth(raw, inner);
    const table = tableRows(
        COLUMNS,
        raw.map((row) => fitTarget(row, room)),
        inner,
    );
    const [header = [], ...body] = table;
    const indent = toolIndent(header, body[0] ?? []);
    const lines = body.flatMap((row, index) => {
        const call = calls[index];
        const error = call === undefined ? null : errorRow(call, indent, inner);
        return error === null ? [row] : [row, error];
    });
    return [header, ...lines].slice(0, BODY_ROWS);
}

function bodyRows(view: ToolsBoxView, inner: number): Cell[][] {
    const tab = view.pane.tab;
    if (tab === 'tools') {
        return toolsRows(view, inner);
    }
    return TABS[tab](view, inner, BODY_ROWS);
}

function clipRow(cells: readonly Cell[], inner: number): Cell[] {
    const kept: Cell[] = [];
    let used = 0;
    for (const entry of cells) {
        const text = truncate(entry.text, inner - used);
        kept.push({ ...entry, text });
        used += displayWidth(text);
    }
    kept.push(cell(' '.repeat(Math.max(0, inner - used)), 'dim'));
    return kept;
}

function boxRow(cells: readonly Cell[], inner: number): Cell[] {
    const edge = (text: string): Cell => cell(text, 'border');
    return [
        edge(`${MARKS.bar} `),
        ...clipRow(cells, inner),
        edge(` ${MARKS.bar}`),
    ];
}

export function toolsBox(view: ToolsBoxView, width: number): Cell[][] {
    const tab = view.pane.tab;
    const inner = Math.max(0, width - SIDE_WIDTH);
    const top = boxTop(tab, width).cells;
    const body = bodyRows(view, inner).map((cells) => boxRow(cells, inner));
    return [top, ...body, plainBottom(width)];
}

function coloredLine(
    ui: Ui,
    e: ResolveInput,
    view: BoxSource,
): (cells: readonly Cell[]) => RenderElement {
    return (cells) => {
        const parts = cells.map((entry) => ({
            text: entry.text,
            color: view.theme.colors[entry.role],
        }));
        return ui.line(e, parts);
    };
}

/**
 * The top border as a tree: the border as one coloured line with the tab
 * hotkey Buttons beside it, drawn zero wide so the tabs show once.
 */
function topElement(ui: Ui, e: ResolveInput, view: BoxSource): RenderElement {
    const top = boxTop(view.pane.tab, view.columns);
    return ui.elements(e).Box({
        flexDirection: 'row',
        children: [
            coloredLine(ui, e, view)(top.cells),
            hiddenTabKeys(ui.elements(e), view.state),
        ],
    });
}

/**
 * The box as a tree: the top border with the tab Buttons, then one row Box
 * per line of cells, or null while the box is closed. `view` is a band view
 * plus the pane state.
 */
export function toolsBoxTree(
    ui: Ui,
    e: ResolveInput,
    view: BoxSource,
): RenderElement | null {
    if (!view.pane.isOpen) {
        return null;
    }
    const boxView = {
        ...view,
        agents: [...view.agents],
        turn: view.turn.number,
    };
    const [, ...rest] = toolsBox(boxView, view.columns);
    const rows = rest.map(coloredLine(ui, e, view));
    const children = [topElement(ui, e, view), ...rows];
    return ui.elements(e).Box({ flexDirection: 'column', children });
}
