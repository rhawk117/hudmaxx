/**
 * Spaced groups: joining, priority dropping at 80, 110, 144 and 200 columns,
 * the label column and the right-aligned tail.
 */
import { describe, expect, test } from 'claude-code/testing';

import {
    fitRow,
    groupCells,
    labelledRow,
    LABEL_WIDTH,
    withTail,
} from '../src/render/groups';
import type { Group } from '../src/render/groups';
import type { Cell } from '../src/render/layout';
import { displayWidth } from '../src/render/width';

const WIDTHS = [80, 110, 144, 200];

function cell(text: string, priority: number): Cell {
    return { text, priority, role: 'text' };
}

function rowText(cells: readonly Cell[]): string {
    return cells.map((entry) => entry.text).join('');
}

function buildGroups(count: number): Group[] {
    return Array.from({ length: count }, (_, index) => ({
        priority: count - index,
        cells: [
            cell(`g${String(index)}-alpha`, 3),
            cell(`g${String(index)}-beta-${'x'.repeat(index)}`, 2),
            cell(`g${String(index)}-gamma`, 1),
        ],
    }));
}

describe('groupCells', () => {
    test('joins cells with a dim dot and groups with three spaces', () => {
        const groups: Group[] = [
            { priority: 2, cells: [cell('a', 1), cell('b', 1)] },
            { priority: 1, cells: [cell('c', 1)] },
        ];
        const cells = groupCells(groups);
        expect(rowText(cells)).toBe('a · b   c');
        const separators = cells.filter((entry) => entry.role === 'dim');
        expect(separators.map((entry) => entry.text)).toEqual([' · ', '   ']);
    });
});

describe('labelledRow', () => {
    test('starts with the label padded to the label width', () => {
        const row = labelledRow('tokens', buildGroups(1), 200);
        expect(row[0]?.text).toBe('tokens  ');
        expect(displayWidth(row[0]?.text ?? '')).toBe(LABEL_WIDTH);
    });

    test('fits the columns after the label at every width', () => {
        for (const columns of WIDTHS) {
            const row = labelledRow('limits', buildGroups(14), columns);
            expect(displayWidth(rowText(row))).toBeLessThanOrEqual(columns);
        }
    });
});

describe('fitRow', () => {
    test('removes nothing from a row that already fits', () => {
        const groups = buildGroups(2);
        expect(fitRow(groups, 500)).toEqual(groups);
    });

    test('drops the lowest priority cell, rightmost among equals, across groups', () => {
        const groups: Group[] = [
            { priority: 2, cells: [cell('aaaa', 3), cell('bbbb', 1)] },
            { priority: 1, cells: [cell('cccc', 3), cell('dddd', 1)] },
        ];
        const width = displayWidth(rowText(groupCells(groups)));
        const fitted = fitRow(groups, width - 1);
        const texts = fitted.flatMap((group) => group.cells.map((c) => c.text));
        expect(texts).toEqual(['aaaa', 'bbbb', 'cccc']);
    });

    test('removes a group left empty and never ends in a separator', () => {
        const groups: Group[] = [
            { priority: 2, cells: [cell('aaaa', 5)] },
            { priority: 1, cells: [cell('bbbb', 1)] },
        ];
        const fitted = fitRow(groups, 6);
        expect(fitted).toHaveLength(1);
        const text = rowText(groupCells(fitted));
        expect(text).toBe('aaaa');
    });

    test('labelledRow ends in no separator and fits at every width', () => {
        for (const columns of WIDTHS) {
            const row = labelledRow('limits', buildGroups(14), columns);
            expect(displayWidth(rowText(row))).toBeLessThanOrEqual(columns);
            expect(rowText(row).trimEnd().endsWith('·')).toBe(false);
        }
    });
});

describe('withTail', () => {
    test('ends the tail exactly at the last column', () => {
        const head = labelledRow('model', buildGroups(2), 100);
        const tail = [cell('v2.1.0', 1)];
        for (const columns of WIDTHS) {
            const row = withTail(head, tail, columns);
            expect(displayWidth(rowText(row))).toBe(columns);
            expect(rowText(row).endsWith('v2.1.0')).toBe(true);
        }
    });

    test('drops trailing cells, never part of one, when the row is too wide', () => {
        const head = groupCells(buildGroups(3));
        const row = withTail(head, [cell('tail', 1)], 40);
        expect(displayWidth(rowText(row))).toBe(40);
        expect(rowText(row).endsWith('tail')).toBe(true);
    });
});
