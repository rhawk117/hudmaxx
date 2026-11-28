/**
 * Tools tab: one counts row, a cell per tool most used first with its
 * failed and running calls, a total, and a right-hand tail of timings and
 * errors. Pure: the view comes in, rows of cells go out.
 */
import { statusGlyph, toolGlyph } from '../../palette/glyphs';
import { formatDuration } from '../../render/format';
import { fitRow, groupCells, withTail } from '../../render/groups';
import type { Group } from '../../render/groups';
import type { GlyphSet } from '../../palette/glyphs';
import type { Cell } from '../../render/layout';
import { displayWidth } from '../../render/width';
import { durationSpan, toolStats, toolTotals } from '../../signals/tool_stats';
import type { ToolCall } from '../../adapter/state';

import type { PaneView, TabBuilder } from './index';
import { feedRows } from './tools_feed';

const EMPTY_LABEL = 'no tool calls yet';
const TAIL_GAP = '  ';
const TAIL_SPACE = 2;
const TOTAL_PRIORITY = 1;
const FIRST_TOOL_PRIORITY = 2;

function plural(count: number, word: string): string {
    if (count === 1) {
        return `1 ${word}`;
    }
    return `${String(count)} ${word}s`;
}

function callState(calls: readonly ToolCall[], glyphs: GlyphSet): string {
    const totals = toolTotals(calls);
    const parts: string[] = [];
    if (totals.failed > 0) {
        parts.push(`${String(totals.failed)} ${statusGlyph('failed', glyphs)}`);
    }
    if (totals.running > 0) {
        parts.push(`${String(totals.running)} running`);
    }
    if (parts.length === 0) {
        return '';
    }
    return ` (${parts.join(', ')})`;
}

function firstSeen(feed: readonly ToolCall[], tool: string): number {
    return feed.findIndex((call) => call.tool === tool);
}

function toolGroups(view: PaneView): Group[] {
    const feed = view.tools.feed;
    const stats = toolStats(feed);
    const groups = stats.map((entry, index) => {
        const glyph = toolGlyph(entry.tool, view.glyphs);
        const own = feed.filter((call) => call.tool === entry.tool);
        const text = `${glyph.glyph} ${entry.tool} ${String(entry.count)}`;
        const cell: Cell = {
            text: text + callState(own, view.glyphs),
            priority: stats.length - index + FIRST_TOOL_PRIORITY,
            role: glyph.role,
        };
        return {
            tool: entry.tool,
            group: { cells: [cell], priority: cell.priority },
        };
    });
    groups.sort((a, b) => firstSeen(feed, a.tool) - firstSeen(feed, b.tool));
    return groups.map((entry) => entry.group);
}

function tailCell(text: string, role: Cell['role']): Cell {
    return { text, priority: 0, role };
}

function tailCells(view: PaneView): Cell[] {
    const feed = view.tools.feed;
    const totals = toolTotals(feed);
    const errors = tailCell(
        `errors ${String(totals.failed)}/${String(totals.total)}`,
        totals.failed > 0 ? 'bad' : 'dim',
    );
    const span = durationSpan(feed);
    if (span === null) {
        return [errors];
    }
    return [
        tailCell(`p50 ${formatDuration(span.medianMs)}`, 'dim'),
        tailCell(TAIL_GAP, 'dim'),
        tailCell(`max ${formatDuration(span.maxMs)}`, 'dim'),
        tailCell(TAIL_GAP, 'dim'),
        errors,
    ];
}

function countsRow(view: PaneView, columns: number): Cell[] {
    const total: Group = {
        cells: [
            {
                text: plural(view.tools.feed.length, 'call'),
                priority: TOTAL_PRIORITY,
                role: 'dim',
            },
        ],
        priority: TOTAL_PRIORITY,
    };
    const tail = tailCells(view);
    const tailWidth = displayWidth(tail.map((cell) => cell.text).join(''));
    const room = columns - tailWidth - TAIL_SPACE;
    const fitted = fitRow([...toolGroups(view), total], room);
    return withTail(groupCells(fitted), tail, columns);
}

export function toolsHeader(view: PaneView, columns: number): Cell[][] {
    if (view.tools.feed.length === 0) {
        return [[{ text: EMPTY_LABEL, priority: 0, role: 'dim' }]];
    }
    return [countsRow(view, columns)];
}

export const toolsTab: TabBuilder = (view, columns, rows) => {
    const header = toolsHeader(view, columns);
    return [...header, ...feedRows(view, columns, rows - header.length)];
};
