/**
 * Tools tab: a header of per-tool statistics, one cell group per tool, most
 * used first. Groups wrap to more rows and are never cut in half. Pure: the
 * view comes in, rows of cells go out.
 */
import { toolGlyph } from '../../palette/glyphs';
import { formatDuration, formatPercent } from '../../render/format';
import { fitSegments } from '../../render/layout';
import type { Cell } from '../../render/layout';
import { displayWidth, truncate } from '../../render/width';
import { toolStats, toolTotals } from '../../signals/tool_stats';
import type { ToolStats } from '../../signals/tool_stats';

import type { PaneView, TabBuilder } from './index';
import { feedRows } from './tools_feed';

const CELL_GAP = ' ';
const GROUP_GAP = '  ';
const NO_DURATION = '-';
const TAB_LABEL = 'tools';

const NAME_PRIORITY = 5;
const COUNT_PRIORITY = 4;
const ERROR_PRIORITY = 3;
const MEDIAN_PRIORITY = 2;
const MAX_PRIORITY = 1;

function duration(label: string, ms: number | null): string {
    return `${label} ${ms === null ? NO_DURATION : formatDuration(ms)}`;
}

function groupCells(stats: ToolStats, view: PaneView, columns: number): Cell[] {
    const glyph = toolGlyph(stats.tool, view.glyphs);
    const name = truncate(`${glyph.glyph} ${stats.tool}`, columns);
    const cells: Cell[] = [
        { text: name, priority: NAME_PRIORITY, role: glyph.role },
        { text: String(stats.count), priority: COUNT_PRIORITY, role: 'text' },
        {
            text: duration('med', stats.medianMs),
            priority: MEDIAN_PRIORITY,
            role: 'dim',
        },
        {
            text: duration('max', stats.maxMs),
            priority: MAX_PRIORITY,
            role: 'dim',
        },
        {
            text: `err ${formatPercent(stats.errorPercent)}`,
            priority: ERROR_PRIORITY,
            role: stats.errorPercent > 0 ? 'bad' : 'dim',
        },
    ];
    return fitSegments(cells, columns, CELL_GAP);
}

function withGaps(cells: readonly Cell[]): Cell[] {
    return cells.flatMap((cell, index) => {
        if (index === 0) {
            return [cell];
        }
        return [{ text: CELL_GAP, priority: 0, role: 'dim' as const }, cell];
    });
}

function cellsWidth(cells: readonly Cell[]): number {
    return displayWidth(cells.map((cell) => cell.text).join(''));
}

function packGroups(groups: readonly Cell[][], columns: number): Cell[][] {
    const gap: Cell = { text: GROUP_GAP, priority: 0, role: 'dim' };
    const rows: Cell[][] = [];
    let row: Cell[] = [];
    for (const group of groups) {
        const cells = withGaps(group);
        const fits =
            cellsWidth(row) + displayWidth(GROUP_GAP) + cellsWidth(cells) <=
            columns;
        if (row.length === 0) {
            row = cells;
        } else if (fits) {
            row = [...row, gap, ...cells];
        } else {
            rows.push(row);
            row = cells;
        }
    }
    if (row.length > 0) {
        rows.push(row);
    }
    return rows;
}

function totalsRow(view: PaneView): Cell[] {
    const totals = toolTotals(view.tools.feed);
    const parts: Cell[] = [
        { text: TAB_LABEL, priority: NAME_PRIORITY, role: 'accent' },
        {
            text: `${String(totals.total)} calls`,
            priority: COUNT_PRIORITY,
            role: 'text',
        },
    ];
    if (totals.failed > 0) {
        parts.push({
            text: `${String(totals.failed)} failed`,
            priority: ERROR_PRIORITY,
            role: 'bad',
        });
    }
    if (totals.running > 0) {
        parts.push({
            text: `${String(totals.running)} running`,
            priority: MEDIAN_PRIORITY,
            role: 'info',
        });
    }
    return withGaps(parts);
}

export function toolsHeader(view: PaneView, columns: number): Cell[][] {
    const groups = toolStats(view.tools.feed).map((stats) =>
        groupCells(stats, view, columns),
    );
    return [totalsRow(view), ...packGroups(groups, columns)];
}

export const toolsTab: TabBuilder = (view, columns, rows) => {
    const header = toolsHeader(view, columns);
    return [...header, ...feedRows(view, columns, rows - header.length)];
};
