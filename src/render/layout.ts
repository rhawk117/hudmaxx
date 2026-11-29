/**
 * Row layout: fits prioritized segments into a terminal row of a given width.
 * Pure; widths come from displayWidth.
 */
import type { ColorRole } from '../palette/themes';

import { displayWidth } from './width';

export interface Segment {
    text: string;
    priority: number;
}

export interface Cell extends Segment {
    role: ColorRole;
    bold?: boolean;
    italic?: boolean;
}

/** The cells' text joined, as the engine draws the row. */
export function cellsText(cells: readonly Segment[]): string {
    return cells.map((cell) => cell.text).join('');
}

/** Columns the joined cells take; measured joined so a joiner at a boundary counts once. */
export function cellsWidth(cells: readonly Segment[]): number {
    return displayWidth(cellsText(cells));
}

function rowWidth(segments: readonly Segment[], separator: string): number {
    const texts = segments.map((segment) => segment.text);
    return displayWidth(texts.join(separator));
}

function lowestPriorityIndex(segments: readonly Segment[]): number {
    const lowest = Math.min(...segments.map((segment) => segment.priority));
    return segments.findLastIndex((segment) => segment.priority === lowest);
}

/**
 * Keeps the original order and drops the lowest priority first until the
 * joined row fits. A width that is not a positive finite number yields an
 * empty row. Among equal priorities the rightmost is dropped first.
 */
export function fitSegments<T extends Segment>(
    segments: readonly T[],
    columns: number,
    separator: string,
): T[] {
    if (!Number.isFinite(columns) || columns <= 0) {
        return [];
    }
    const kept = [...segments];
    while (kept.length > 0 && rowWidth(kept, separator) > columns) {
        kept.splice(lowestPriorityIndex(kept), 1);
    }
    return kept;
}
