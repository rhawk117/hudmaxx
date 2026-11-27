/**
 * Tools tab live feed: one row per call, newest at the bottom, with time,
 * agent, glyph and tool, target, result, duration and status. A failed call
 * adds an indented error row; a running call draws in the accent color with
 * its elapsed time. Pure: the view comes in, rows of cells go out.
 */
import { statusGlyph, toolGlyph } from '../../palette/glyphs';
import type { ColorRole } from '../../palette/themes';
import { formatClock, formatDuration } from '../../render/format';
import type { Cell } from '../../render/layout';
import { displayWidth, padEnd, padStart, truncate } from '../../render/width';
import type { ToolCall } from '../../adapter/state';

import type { PaneView } from './index';

const MAIN_AGENT = 'main';
const NO_DURATION = '-';
const GAP = ' ';
const ERROR_INDENT = '  ';

const TIME_WIDTH = 8;
const AGENT_WIDTH = 10;
const TOOL_WIDTH = 16;
const RESULT_WIDTH = 12;
const DURATION_WIDTH = 7;
const STATUS_WIDTH = 1;
const MIN_TARGET = 16;

interface Layout {
    hasAgent: boolean;
    hasResult: boolean;
    target: number;
}

function agentName(view: PaneView, call: ToolCall): string {
    if (call.agentId === null) {
        return MAIN_AGENT;
    }
    const agent = view.agents.find((entry) => entry.id === call.agentId);
    return agent?.name ?? MAIN_AGENT;
}

function layoutFor(columns: number): Layout {
    const base = TIME_WIDTH + TOOL_WIDTH + DURATION_WIDTH + STATUS_WIDTH;
    const baseGaps = 4;
    const options = [
        { hasAgent: true, hasResult: true },
        { hasAgent: true, hasResult: false },
        { hasAgent: false, hasResult: false },
    ];
    for (const option of options) {
        const agent = option.hasAgent ? AGENT_WIDTH + 1 : 0;
        const result = option.hasResult ? RESULT_WIDTH + 1 : 0;
        const target = columns - (base + baseGaps + agent + result);
        if (target >= MIN_TARGET) {
            return { ...option, target };
        }
    }
    const target = columns - (base + baseGaps);
    return { hasAgent: false, hasResult: false, target: Math.max(0, target) };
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

function cell(text: string, priority: number, role: ColorRole): Cell {
    return { text, priority, role };
}

function callCells(view: PaneView, call: ToolCall, layout: Layout): Cell[] {
    const isRunning = call.status === 'running';
    const glyph = toolGlyph(call.tool, view.glyphs);
    const tint = (role: ColorRole): ColorRole => (isRunning ? 'accent' : role);
    const tool = padEnd(
        truncate(`${glyph.glyph} ${call.tool}`, TOOL_WIDTH),
        TOOL_WIDTH,
    );
    const cells: Cell[] = [
        cell(padEnd(formatClock(call.at), TIME_WIDTH), 1, tint('dim')),
    ];
    if (layout.hasAgent) {
        const name = truncate(agentName(view, call), AGENT_WIDTH);
        cells.push(cell(padEnd(name, AGENT_WIDTH), 1, tint('text')));
    }
    cells.push(cell(tool, 1, tint(glyph.role)));
    cells.push(
        cell(
            padEnd(truncate(call.target, layout.target), layout.target),
            1,
            tint('text'),
        ),
    );
    if (layout.hasResult) {
        const result = truncate(call.result, RESULT_WIDTH);
        cells.push(cell(padEnd(result, RESULT_WIDTH), 1, tint('dim')));
    }
    const duration = padStart(durationText(call, view.now), DURATION_WIDTH);
    cells.push(cell(duration, 1, tint('dim')));
    cells.push(
        cell(statusGlyph(call.status, view.glyphs), 1, statusRole(call)),
    );
    return cells;
}

function joinCells(cells: readonly Cell[]): Cell[] {
    return cells.flatMap((entry, index) => {
        if (index === 0) {
            return [entry];
        }
        return [cell(GAP, 0, 'dim'), entry];
    });
}

function errorRow(call: ToolCall, columns: number): Cell[] | null {
    if (call.status !== 'failed' || call.error === null || call.error === '') {
        return null;
    }
    const room = columns - displayWidth(ERROR_INDENT);
    return [
        cell(ERROR_INDENT, 0, 'dim'),
        cell(truncate(call.error, room), 1, 'bad'),
    ];
}

function callRows(view: PaneView, call: ToolCall, columns: number): Cell[][] {
    const layout = layoutFor(columns);
    const rows = [joinCells(callCells(view, call, layout))];
    const error = errorRow(call, columns);
    if (error !== null) {
        rows.push(error);
    }
    return rows;
}

export function feedRows(
    view: PaneView,
    columns: number,
    maxRows: number,
): Cell[][] {
    if (maxRows <= 0 || columns <= 0) {
        return [];
    }
    const rows = view.tools.feed.flatMap((call) =>
        callRows(view, call, columns),
    );
    return rows.slice(-maxRows);
}
