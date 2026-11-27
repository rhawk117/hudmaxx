/**
 * Tools tab live feed as an aligned table: a header row, then one row per
 * call with the elapsed time in the turn, agent, glyph and tool, target,
 * result, duration and status mark. A failed call adds an indented error row;
 * a running call draws in the accent color. Narrow panes drop whole columns
 * (result, then agent, then time). Pure: the view comes in, rows of cells go out.
 */
import { MARKS, statusGlyph, toolGlyph } from '../../palette/glyphs';
import type { ColorRole } from '../../palette/themes';
import { formatDuration } from '../../render/format';
import { tableRows } from '../../render/frame';
import type { TableColumn } from '../../render/frame';
import type { Cell } from '../../render/layout';
import { displayWidth, truncate } from '../../render/width';
import type { ToolCall } from '../../adapter/state';
import { agentTypeRole } from '../agent_row';

import type { PaneView } from './index';

const MAIN_AGENT = 'main';
const NO_DURATION = '-';
const GAP_WIDTH = 2;
const GLYPH_INDENT = 2;
const MIN_TARGET = 16;
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const SECOND_DIGITS = 2;

const TIME = 0;
const AGENT = 1;
const TOOL = 2;
const TARGET = 3;
const RESULT = 4;
const DROP_ORDER: readonly number[] = [RESULT, AGENT, TIME];

const COLUMNS: TableColumn[] = [
    { header: 'time', priority: 3, align: 'left' },
    { header: 'agent', priority: 2, align: 'left' },
    { header: 'tool', priority: 5, align: 'left' },
    { header: 'target', priority: 5, align: 'left' },
    { header: 'result', priority: 1, align: 'left' },
    { header: 'dur', priority: 4, align: 'right' },
    { header: '', priority: 5, align: 'left' },
];

function cell(text: string, role: ColorRole): Cell {
    return { text, priority: 1, role };
}

function turnStarts(feed: readonly ToolCall[]): Map<number, number> {
    const starts = new Map<number, number>();
    for (const call of feed) {
        const known = starts.get(call.turn);
        if (known === undefined || call.at < known) {
            starts.set(call.turn, call.at);
        }
    }
    return starts;
}

function formatElapsed(ms: number): string {
    const totalSeconds = Math.floor(Math.max(0, ms) / MS_PER_SECOND);
    const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
    const seconds = String(totalSeconds % SECONDS_PER_MINUTE);
    return `${String(minutes)}:${seconds.padStart(SECOND_DIGITS, '0')}`;
}

function agentOf(
    view: PaneView,
    call: ToolCall,
): { name: string; role: ColorRole } {
    const agent = view.agents.find((entry) => entry.id === call.agentId);
    if (agent === undefined) {
        return { name: MAIN_AGENT, role: agentTypeRole('general') };
    }
    return { name: agent.name, role: agentTypeRole(agent.type) };
}

function statusRole(call: ToolCall): ColorRole {
    if (call.status === 'failed') {
        return 'bad';
    }
    if (call.status === 'running') {
        return 'accent';
    }
    return 'ok';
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

function resultText(call: ToolCall): string {
    if (call.status === 'running') {
        return 'running';
    }
    return call.result;
}

function elapsedOf(call: ToolCall, start: number): number {
    return call.sinceTurnMs ?? call.at - start;
}

function rawRow(view: PaneView, call: ToolCall, start: number): Cell[] {
    const isRunning = call.status === 'running';
    const tint = (role: ColorRole): ColorRole => (isRunning ? 'accent' : role);
    const glyph = toolGlyph(call.tool, view.glyphs);
    const agent = agentOf(view, call);
    return [
        cell(formatElapsed(elapsedOf(call, start)), tint('dim')),
        cell(agent.name, agent.role),
        cell(`${glyph.glyph} ${call.tool}`, tint(glyph.role)),
        cell(call.target, tint('text')),
        cell(resultText(call), tint('dim')),
        cell(durationText(call, view.now), tint('dim')),
        cell(statusGlyph(call.status, view.glyphs), statusRole(call)),
    ];
}

function columnWidth(index: number, rows: readonly Cell[][]): number {
    let size = displayWidth(COLUMNS[index]?.header ?? '');
    for (const row of rows) {
        size = Math.max(size, displayWidth(row[index]?.text ?? ''));
    }
    return size;
}

function targetRoom(
    rows: readonly Cell[][],
    columns: number,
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
    return columns - used;
}

function targetWidth(rows: readonly Cell[][], columns: number): number {
    let room = 0;
    for (let dropped = 0; dropped <= DROP_ORDER.length; dropped += 1) {
        room = targetRoom(rows, columns, dropped);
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

function errorRow(
    call: ToolCall,
    indent: number,
    columns: number,
): Cell[] | null {
    if (call.status !== 'failed' || call.error === null || call.error === '') {
        return null;
    }
    const text = truncate(
        `${MARKS.elbow} ${call.error}`,
        Math.max(0, columns - indent),
    );
    return [cell(' '.repeat(indent), 'dim'), cell(text, 'bad')];
}

function indentOf(
    header: readonly Cell[],
    first: readonly Cell[] | undefined,
): number {
    const toolIndex = header.findIndex(
        (entry) => entry.text.trim() === COLUMNS[TOOL]?.header,
    );
    if (toolIndex < 0 || first === undefined) {
        return 0;
    }
    let indent = GLYPH_INDENT;
    for (const entry of first.slice(0, toolIndex)) {
        indent += displayWidth(entry.text);
    }
    return indent;
}

function withErrors(
    table: Cell[][],
    feed: readonly ToolCall[],
    columns: number,
): Cell[][] {
    const [header = [], ...body] = table;
    const indent = indentOf(header, body[0]);
    const lines = body.flatMap((row, index) => {
        const call = feed[index];
        const error =
            call === undefined ? null : errorRow(call, indent, columns);
        return error === null ? [row] : [row, error];
    });
    return [header, ...lines];
}

export function feedRows(
    view: PaneView,
    columns: number,
    maxRows: number,
): Cell[][] {
    const feed = view.tools.feed;
    if (maxRows <= 0 || columns <= 0 || feed.length === 0) {
        return [];
    }
    const starts = turnStarts(feed);
    const raw = feed.map((call) =>
        rawRow(view, call, starts.get(call.turn) ?? call.at),
    );
    const room = targetWidth(raw, columns);
    const table = tableRows(
        COLUMNS,
        raw.map((row) => fitTarget(row, room)),
        columns,
    );
    if (table.length === 0) {
        return [];
    }
    const [header = [], ...lines] = withErrors(table, feed, columns);
    const bodyRows = maxRows - 1;
    if (bodyRows <= 0) {
        return [header];
    }
    return [header, ...lines.slice(-bodyRows)];
}
