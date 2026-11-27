/**
 * Row groups: a row is spaced groups of cells that drop by priority.
 * Cells in a group are joined by " · ", groups by three spaces. Pure.
 */
import { MARKS } from '../palette/glyphs';

import { fitSegments } from './layout';
import type { Cell, Segment } from './layout';
import { displayWidth, padEnd, truncate } from './width';

export interface Group {
    cells: Cell[];
    priority: number;
}

export const LABEL_WIDTH = 8;

const CELL_SEPARATOR = ` ${MARKS.dot} `;
const GROUP_GAP = '   ';

interface SizedGroup extends Segment {
    group: Group;
}

function cellsWidth(cells: readonly Cell[]): number {
    return displayWidth(cells.map((cell) => cell.text).join(''));
}

function separatorCell(text: string): Cell {
    return { text, priority: 0, role: 'dim' };
}

function joinedCells(cells: readonly Cell[]): Cell[] {
    const joined: Cell[] = [];
    for (const cell of cells) {
        if (joined.length > 0) {
            joined.push(separatorCell(CELL_SEPARATOR));
        }
        joined.push(cell);
    }
    return joined;
}

function sizeGroup(group: Group): SizedGroup {
    const text = joinedCells(group.cells)
        .map((cell) => cell.text)
        .join('');
    return { text, priority: group.priority, group };
}

function highestPriority(groups: readonly Group[]): Group | null {
    let best: Group | null = null;
    for (const group of groups) {
        if (best === null || group.priority > best.priority) {
            best = group;
        }
    }
    return best;
}

function fitCells(group: Group, columns: number): Group[] {
    const cells = fitSegments(group.cells, columns, CELL_SEPARATOR);
    if (cells.length === 0) {
        return [];
    }
    return [{ cells, priority: group.priority }];
}

/**
 * Drops whole groups, lowest priority first (rightmost among equals), and
 * only when one group is left and still too wide drops its cells the same way.
 */
export function fitGroups(groups: readonly Group[], columns: number): Group[] {
    const filled = groups.filter((group) => group.cells.length > 0);
    const sized = fitSegments(
        filled.map((group) => sizeGroup(group)),
        columns,
        GROUP_GAP,
    );
    if (sized.length > 0) {
        return sized.map((entry) => entry.group);
    }
    const last = highestPriority(filled);
    if (last === null) {
        return [];
    }
    return fitCells(last, columns);
}

export function groupCells(groups: readonly Group[]): Cell[] {
    const cells: Cell[] = [];
    for (const group of groups) {
        if (cells.length > 0) {
            cells.push(separatorCell(GROUP_GAP));
        }
        cells.push(...joinedCells(group.cells));
    }
    return cells;
}

function totalWidth(groups: readonly Group[]): number {
    return cellsWidth(groupCells(groups));
}

function cellCount(groups: readonly Group[]): number {
    return groups.reduce((sum, group) => sum + group.cells.length, 0);
}

/**
 * Removes the lowest priority cell, the rightmost among equals, and any
 * group that is left empty.
 */
function dropLowest(groups: readonly Group[]): Group[] {
    let lowest = Number.POSITIVE_INFINITY;
    let target = -1;
    let at = -1;
    groups.forEach((group, groupIndex) => {
        group.cells.forEach((cell, cellIndex) => {
            if (cell.priority <= lowest) {
                lowest = cell.priority;
                target = groupIndex;
                at = cellIndex;
            }
        });
    });
    return groups
        .map((group, groupIndex) => {
            if (groupIndex !== target) {
                return group;
            }
            const cells = group.cells.filter((_cell, index) => index !== at);
            return { ...group, cells };
        })
        .filter((group) => group.cells.length > 0);
}

/**
 * Makes the row fit by dropping single cells across all groups, lowest
 * priority first (rightmost among equals), and any group left empty. A row
 * that already fits is returned whole.
 */
export function fitRow(groups: readonly Group[], columns: number): Group[] {
    let kept = groups.filter((group) => group.cells.length > 0);
    while (cellCount(kept) > 0 && totalWidth(kept) > columns) {
        kept = dropLowest(kept);
    }
    return kept;
}

export function labelledRow(
    label: string,
    groups: readonly Group[],
    columns: number,
): Cell[] {
    const text = padEnd(truncate(label, LABEL_WIDTH - 1), LABEL_WIDTH);
    const labelCell: Cell = { text, priority: 0, role: 'dim' };
    const fitted = fitRow(groups, columns - LABEL_WIDTH);
    return [labelCell, ...groupCells(fitted)];
}

function isSeparator(cell: Cell): boolean {
    const text = cell.text.trim();
    return cell.role === 'dim' && (text === '' || text === MARKS.dot);
}

function trimToWidth(cells: readonly Cell[], columns: number): Cell[] {
    const kept = [...cells];
    while (kept.length > 0 && cellsWidth(kept) > columns) {
        kept.pop();
    }
    let last = kept.at(-1);
    while (last !== undefined && isSeparator(last)) {
        kept.pop();
        last = kept.at(-1);
    }
    return kept;
}

/**
 * Puts the tail so it ends exactly at the last column. A row too wide for
 * the tail loses cells from its right end, never a part of a cell.
 */
export function withTail(
    cells: readonly Cell[],
    tail: readonly Cell[],
    columns: number,
): Cell[] {
    const tailWidth = cellsWidth(tail);
    if (!Number.isFinite(columns) || tailWidth > columns) {
        return [];
    }
    const head = trimToWidth(cells, columns - tailWidth - 1);
    const filler = ' '.repeat(columns - tailWidth - cellsWidth(head));
    return [...head, separatorCell(filler), ...tail];
}
