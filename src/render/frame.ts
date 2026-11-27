/**
 * Frame drawing: the titled top border, plain bottom and rule lines, and
 * aligned table columns. Pure; every width comes from displayWidth, and every
 * returned border line is exactly as wide as the columns it was given.
 */
import { BOX } from '../palette/glyphs';
import type { ColorRole } from '../palette/themes';

import { fitSegments } from './layout';
import type { Cell } from './layout';
import { displayWidth, padEnd, padStart, truncate } from './width';

export interface TableColumn {
    header: string;
    priority: number;
    align: 'left' | 'right';
}

const BORDER_ROLE: ColorRole = 'border';
const HEADER_ROLE: ColorRole = 'dim';
const BODY_ROLE: ColorRole = 'text';
const FRAME_PRIORITY = 1;
const RULE = BOX.rule;
const GAP = '  ';
// Columns taken by the frame around a title: corner, rule, space, space, rule, corner.
const TITLE_FRAME = 6;
// The same with a tail: the closing corner becomes a space pair and a rule, space, corner.
const TAIL_FRAME = 9;
const MIN_PLAIN = 2;

function frameCell(text: string): Cell {
    return { text, priority: FRAME_PRIORITY, role: BORDER_ROLE };
}

function cellsWidth(cells: readonly Cell[]): number {
    let total = 0;
    for (const cell of cells) {
        total += displayWidth(cell.text);
    }
    return total;
}

/**
 * Keeps whole cells while they fit and cuts the first one that does not with
 * an ellipsis; later cells are dropped.
 */
function clipCells(cells: readonly Cell[], budget: number): Cell[] {
    const kept: Cell[] = [];
    let remaining = budget;
    for (const cell of cells) {
        if (remaining <= 0) {
            break;
        }
        const width = displayWidth(cell.text);
        if (width <= remaining) {
            kept.push(cell);
            remaining -= width;
            continue;
        }
        kept.push({ ...cell, text: truncate(cell.text, remaining) });
        break;
    }
    return kept;
}

function cornerLine(left: string, right: string, columns: number): Cell[] {
    if (!Number.isFinite(columns) || columns <= 0) {
        return [];
    }
    if (columns < MIN_PLAIN) {
        return [frameCell(RULE.repeat(columns))];
    }
    const fill = RULE.repeat(columns - MIN_PLAIN);
    return [frameCell(left + fill + right)];
}

/**
 * Draws the top border: corner, title, rule fill, tail, corner. When the title and tail cannot both fit the
 * tail is dropped, then the title is cut with an ellipsis. The line is always
 * exactly `columns` wide, with the tail at the right end.
 */
export function titledTop(
    title: Cell[],
    tail: Cell[],
    columns: number,
): Cell[] {
    const room = columns - TITLE_FRAME;
    if (!Number.isFinite(columns) || room <= 0 || cellsWidth(title) === 0) {
        return cornerLine(BOX.topLeft, BOX.topRight, columns);
    }
    const shown = clipCells(title, room);
    const titleWidth = cellsWidth(shown);
    const tailWidth = cellsWidth(tail);
    const showTail =
        tailWidth > 0 && titleWidth + tailWidth <= columns - TAIL_FRAME;
    if (!showTail) {
        const fill = columns - TITLE_FRAME + 1 - titleWidth;
        return [
            frameCell(`${BOX.topLeft}${RULE} `),
            ...shown,
            frameCell(` ${RULE.repeat(fill)}${BOX.topRight}`),
        ];
    }
    const fill = columns - TAIL_FRAME + 1 - titleWidth - tailWidth;
    return [
        frameCell(`${BOX.topLeft}${RULE} `),
        ...shown,
        frameCell(` ${RULE.repeat(fill)} `),
        ...tail,
        frameCell(` ${RULE}${BOX.topRight}`),
    ];
}

export function plainBottom(columns: number): Cell[] {
    return cornerLine(BOX.bottomLeft, BOX.bottomRight, columns);
}

export function ruleLine(columns: number): Cell[] {
    if (!Number.isFinite(columns) || columns <= 0) {
        return [];
    }
    return [frameCell(RULE.repeat(columns))];
}

interface SizedColumn {
    text: string;
    priority: number;
    index: number;
}

function columnSize(
    column: TableColumn,
    rows: readonly Cell[][],
    index: number,
): number {
    let size = displayWidth(column.header);
    for (const row of rows) {
        size = Math.max(size, displayWidth(row[index]?.text ?? ''));
    }
    return size;
}

function alignText(
    text: string,
    size: number,
    align: 'left' | 'right',
): string {
    if (align === 'right') {
        return padStart(text, size);
    }
    return padEnd(text, size);
}

function placeCell(
    cell: Cell,
    sized: SizedColumn,
    columns: readonly TableColumn[],
): Cell {
    const column = columns[sized.index];
    const size = displayWidth(sized.text);
    return {
        ...cell,
        text: alignText(cell.text, size, column?.align ?? 'left'),
    };
}

function withGaps(cells: Cell[]): Cell[] {
    return cells.map((cell, position) => {
        if (position === cells.length - 1) {
            return cell;
        }
        return { ...cell, text: cell.text + GAP };
    });
}

/**
 * Returns the header row followed by one row per input row. Every column has
 * one width across all rows, so it starts at the same display column in each.
 * Columns that do not fit `width` are dropped whole, lowest priority first.
 */
export function tableRows(
    columns: TableColumn[],
    rows: Cell[][],
    width: number,
): Cell[][] {
    const probes: SizedColumn[] = columns.map((column, index) => ({
        text: ' '.repeat(columnSize(column, rows, index)),
        priority: column.priority,
        index,
    }));
    const kept = fitSegments(probes, width, GAP);
    if (kept.length === 0) {
        return [];
    }
    const buildRow = (pick: (sized: SizedColumn) => Cell): Cell[] =>
        withGaps(kept.map((sized) => placeCell(pick(sized), sized, columns)));
    const header = buildRow((sized) => ({
        text: columns[sized.index]?.header ?? '',
        priority: sized.priority,
        role: HEADER_ROLE,
    }));
    const body = rows.map((row) =>
        buildRow((sized) => ({
            text: '',
            priority: sized.priority,
            role: BODY_ROLE,
            ...row[sized.index],
        })),
    );
    return [header, ...body];
}
