/**
 * Cells to coloured spans: the one place a cell's colour role is looked up in
 * a theme, and the one place its bold and italic flags become text style.
 */
import type { Theme } from '../palette/themes';
import type { Cell } from './layout';

export interface PaintedCell {
    text: string;
    color: string;
    weight?: 'bold';
    italic?: true;
}

export function paintCell(cell: Cell, theme: Theme): PaintedCell {
    const painted: PaintedCell = {
        text: cell.text,
        color: theme.colors[cell.role],
    };
    if (cell.bold === true) {
        painted.weight = 'bold';
    }
    if (cell.italic === true) {
        painted.italic = true;
    }
    return painted;
}

export function paintCells(
    cells: readonly Cell[],
    theme: Theme,
): PaintedCell[] {
    return cells.map((cell) => paintCell(cell, theme));
}
