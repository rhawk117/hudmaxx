/**
 * Titled border line and aligned table columns at 80, 110, 144 and 200 columns.
 */
import { describe, expect, test } from 'claude-code/testing';

import {
    plainBottom,
    ruleLine,
    tableRows,
    titledTop,
} from '../src/render/frame';
import type { TableColumn } from '../src/render/frame';
import type { Cell } from '../src/render/layout';
import { displayWidth } from '../src/render/width';

const WIDTHS = [80, 110, 144, 200];

function cell(text: string): Cell {
    return { text, priority: 1, role: 'text' };
}

function lineText(cells: readonly Cell[]): string {
    return cells.map((item) => item.text).join('');
}

describe('titledTop', () => {
    test('is exactly as wide as the columns and keeps the tail right', () => {
        for (const columns of WIDTHS) {
            const line = lineText(
                titledTop([cell('hudmaxx')], [cell('12:30')], columns),
            );
            expect(displayWidth(line)).toBe(columns);
            expect(line.startsWith('┌─ hudmaxx ─')).toBe(true);
            expect(line.endsWith(' 12:30 ─┐')).toBe(true);
        }
    });

    test('drops the tail first, then cuts the title with an ellipsis', () => {
        const title = [cell('a long session title')];
        const tail = [cell('tail text')];
        const noTail = lineText(titledTop(title, tail, 28));
        expect(noTail).toBe('┌─ a long session title ───┐');
        expect(displayWidth(noTail)).toBe(28);
        const cut = lineText(titledTop(title, tail, 14));
        expect(displayWidth(cut)).toBe(14);
        expect(cut).toContain('…');
        expect(cut).not.toContain('tail');
    });

    test('stays exact at every width from 1 to 60 with wide characters', () => {
        for (let columns = 1; columns <= 60; columns += 1) {
            const line = lineText(
                titledTop([cell('日本語 title')], [cell('尾')], columns),
            );
            expect(displayWidth(line)).toBe(columns);
        }
    });
});

describe('plainBottom and ruleLine', () => {
    test('match the given width', () => {
        for (const columns of WIDTHS) {
            expect(displayWidth(lineText(plainBottom(columns)))).toBe(columns);
            expect(displayWidth(lineText(ruleLine(columns)))).toBe(columns);
        }
        expect(lineText(plainBottom(4))).toBe('└──┘');
        expect(ruleLine(0)).toEqual([]);
    });
});

const COLUMNS: TableColumn[] = [
    { header: 'name', priority: 5, align: 'left' },
    { header: 'count', priority: 3, align: 'right' },
    { header: 'note', priority: 1, align: 'left' },
];

const ROWS: Cell[][] = [
    [cell('Bash'), cell('12'), cell('plain note')],
    [cell('日本語'), cell('1234'), cell('wide 🚀 row')],
];

function startColumns(row: readonly Cell[]): number[] {
    const starts: number[] = [];
    let offset = 0;
    for (const item of row) {
        starts.push(offset);
        offset += displayWidth(item.text);
    }
    return starts;
}

describe('tableRows', () => {
    test('starts each column at the same display column in every row', () => {
        const table = tableRows(COLUMNS, ROWS, 80);
        expect(table).toHaveLength(3);
        const expected = startColumns(table[0] ?? []);
        for (const row of table) {
            expect(startColumns(row)).toEqual(expected);
            expect(displayWidth(lineText(row))).toBe(
                displayWidth(lineText(table[0] ?? [])),
            );
        }
    });

    test('right-aligns numbers to the column end', () => {
        const table = tableRows(COLUMNS, ROWS, 80);
        expect(table[1]?.[1]?.text.trimEnd().endsWith('12')).toBe(true);
        expect(table[1]?.[1]?.text.startsWith('   12')).toBe(true);
    });

    test('drops the lowest-priority columns whole when too wide', () => {
        const full = tableRows(COLUMNS, ROWS, 200);
        expect(full[0]).toHaveLength(3);
        const narrow = tableRows(COLUMNS, ROWS, 16);
        expect(narrow[0]?.map((item) => item.text.trim())).toEqual([
            'name',
            'count',
        ]);
        for (const row of narrow) {
            expect(displayWidth(lineText(row))).toBeLessThanOrEqual(16);
        }
        const tiny = tableRows(COLUMNS, ROWS, 7);
        expect(tiny[0]).toHaveLength(1);
    });

    test('stays within the width at 80, 110, 144 and 200', () => {
        for (const columns of WIDTHS) {
            for (const row of tableRows(COLUMNS, ROWS, columns)) {
                expect(displayWidth(lineText(row))).toBeLessThanOrEqual(
                    columns,
                );
            }
        }
    });
});
