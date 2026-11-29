/**
 * Status line grid: turns the groups of each row into aligned lines. A group
 * is a list of cells; group N starts at one shared column in every row, with
 * at least three spaces after the widest group before it. When the width
 * cannot hold every group the right group drops from all rows together, then
 * the one before it. With fewer rows allowed the order kept is model, cache,
 * tokens. Pure: widths come from displayWidth.
 */
import { MARKS } from '../../palette/glyphs';
import type { ColorRole } from '../../palette/themes';
import { LABEL_WIDTH } from '../../render/groups';
import type { Cell } from '../../render/layout';
import { displayWidth, padEnd } from '../../render/width';

export type Group = Cell[];

export interface GridRow {
    label: string;
    groups: readonly Group[];
}

const INDENT = 2;
const MIN_GAP = 3;
const AIRY_GAP = 5;
const WIDE_COLUMNS = 144;
const NARROW_GROUPS = 3;
const WIDE_GROUPS = 4;
const MODEL_ROW = 0;
const TOKENS_ROW = 1;
const CACHE_ROW = 2;
const KEEP_ORDER = [MODEL_ROW, CACHE_ROW, TOKENS_ROW];
const DOT = ` ${MARKS.dot} `;
const SPACE = ' ';
const FACT_PRIORITY = 1;

export function span(text: string, role: ColorRole): Cell {
    return { text, priority: FACT_PRIORITY, role };
}

function joinFacts(facts: readonly Cell[][], separator: string): Group {
    const joined: Group = [];
    for (const fact of facts) {
        if (joined.length > 0) {
            joined.push(span(separator, 'dim'));
        }
        joined.push(...fact);
    }
    return joined;
}

/** Facts joined by a dim dot. */
export function dotted(facts: readonly Cell[][]): Group {
    return joinFacts(facts, DOT);
}

/** Facts joined by one space. */
export function spaced(facts: readonly Cell[][]): Group {
    return joinFacts(facts, SPACE);
}

function groupWidth(group: readonly Cell[]): number {
    return displayWidth(group.map((cell) => cell.text).join(''));
}

function isSeparator(cell: Cell): boolean {
    const text = cell.text.trim();
    return cell.role === 'dim' && (text === '' || text === MARKS.dot);
}

function maxGroups(columns: number): number {
    return columns >= WIDE_COLUMNS ? WIDE_GROUPS : NARROW_GROUPS;
}

function keptRows(rows: readonly GridRow[], limit: number): GridRow[] {
    const count = Math.max(0, Math.floor(limit));
    const indexes = KEEP_ORDER.filter((index) => index < rows.length)
        .slice(0, count)
        .sort((a, b) => a - b);
    return indexes
        .map((index) => rows[index])
        .filter((row) => row !== undefined);
}

function occupiedColumns(rows: readonly GridRow[]): number[] {
    const longest = Math.max(0, ...rows.map((row) => row.groups.length));
    const occupied: number[] = [];
    for (let index = 0; index < longest; index += 1) {
        const hasFact = rows.some(
            (row) => (row.groups[index]?.length ?? 0) > 0,
        );
        if (hasFact) {
            occupied.push(index);
        }
    }
    return occupied;
}

function compacted(rows: readonly GridRow[]): GridRow[] {
    const occupied = occupiedColumns(rows);
    return rows.map((row) => ({
        label: row.label,
        groups: occupied.map((index) => row.groups[index] ?? []),
    }));
}

function columnWidths(rows: readonly GridRow[]): number[] {
    const longest = Math.max(0, ...rows.map((row) => row.groups.length));
    return Array.from({ length: longest }, (_, index) =>
        Math.max(0, ...rows.map((row) => groupWidth(row.groups[index] ?? []))),
    );
}

function neededWidth(
    widths: readonly number[],
    count: number,
    gap: number,
): number {
    const shown = widths.slice(0, count).reduce((sum, width) => sum + width, 0);
    return INDENT + LABEL_WIDTH + shown + gap * Math.max(0, count - 1);
}

interface Plan {
    count: number;
    gap: number;
}

function planColumns(widths: readonly number[], columns: number): Plan {
    const most = Math.min(maxGroups(columns), widths.length);
    for (let count = most; count > 1; count -= 1) {
        if (neededWidth(widths, count, AIRY_GAP) <= columns) {
            return { count, gap: AIRY_GAP };
        }
        if (neededWidth(widths, count, MIN_GAP) <= columns) {
            return { count, gap: MIN_GAP };
        }
    }
    return { count: Math.min(1, most), gap: MIN_GAP };
}

function trimmedToWidth(group: readonly Cell[], available: number): Group {
    let kept = [...group];
    while (kept.length > 0 && groupWidth(kept) > available) {
        const at = kept.findLastIndex((cell) => isSeparator(cell));
        kept = at === -1 ? [] : kept.slice(0, at);
    }
    return kept;
}

function labelCell(label: string): Cell {
    const text = ' '.repeat(INDENT) + padEnd(label, LABEL_WIDTH);
    return span(text, 'dim');
}

function layoutLine(
    row: GridRow,
    plan: Plan,
    widths: readonly number[],
): Cell[] {
    const line: Cell[] = [labelCell(row.label)];
    let owed = 0;
    for (let index = 0; index < plan.count; index += 1) {
        const group = row.groups[index] ?? [];
        const width = widths[index] ?? 0;
        if (group.length === 0) {
            owed += width + plan.gap;
            continue;
        }
        if (owed > 0) {
            line.push(span(' '.repeat(owed), 'dim'));
        }
        line.push(...group);
        owed = width - groupWidth(group) + plan.gap;
    }
    return line;
}

function soloLine(row: GridRow, columns: number): Cell[] {
    const first = row.groups[0] ?? [];
    const available = columns - INDENT - LABEL_WIDTH;
    return [labelCell(row.label), ...trimmedToWidth(first, available)];
}

/**
 * Lays the rows out for a width: one shared start column per group. A width
 * too small for the label column yields no lines.
 */
export function buildGrid(
    rows: readonly GridRow[],
    columns: number,
    maxRows: number,
): Cell[][] {
    if (!Number.isFinite(columns) || columns < INDENT + LABEL_WIDTH) {
        return [];
    }
    const shown = compacted(keptRows(rows, maxRows));
    const widths = columnWidths(shown);
    const plan = planColumns(widths, columns);
    if (plan.count <= 1) {
        return shown.map((row) => soloLine(row, columns));
    }
    return shown.map((row) => layoutLine(row, plan, widths));
}
