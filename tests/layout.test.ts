/**
 * Row fitting at 80, 110, 144 and 200 columns, and priority-ordered dropping.
 */
import { describe, expect, test } from 'claude-code/testing';

import { fitSegments } from '../src/render/layout';
import type { Segment } from '../src/render/layout';
import { displayWidth } from '../src/render/width';

const SEPARATOR = ' │ ';
const WIDTHS = [80, 110, 144, 200];

function buildSegments(count: number): Segment[] {
    return Array.from({ length: count }, (_, index) => ({
        text: `segment-${String(index)}-${'x'.repeat(index * 3)}`,
        priority: count - index,
    }));
}

describe('fitSegments', () => {
    test('never exceeds the width at 80, 110, 144 and 200 columns', () => {
        const segments = buildSegments(30);
        for (const columns of WIDTHS) {
            const fitted = fitSegments(segments, columns, SEPARATOR);
            const row = fitted.map((segment) => segment.text).join(SEPARATOR);
            expect(displayWidth(row)).toBeLessThanOrEqual(columns);
            expect(fitted.length).toBeGreaterThan(0);
        }
    });

    test('drops the lowest priority first and keeps the original order', () => {
        const segments: Segment[] = [
            { text: 'aaaa', priority: 2 },
            { text: 'bbbb', priority: 1 },
            { text: 'cccc', priority: 3 },
        ];
        const fitted = fitSegments(segments, 10, '|');
        expect(fitted.map((segment) => segment.text)).toEqual(['aaaa', 'cccc']);
    });

    test('keeps the bold and italic marks on the cells that remain', () => {
        const cells = [
            { text: 'aaaa', priority: 2, bold: true },
            { text: 'bbbb', priority: 1 },
            { text: 'cccc', priority: 3, italic: true },
        ];
        const fitted = fitSegments(cells, 10, '|');
        expect(fitted).toEqual([cells[0], cells[2]]);
        expect(fitted[0]?.bold).toBe(true);
        expect(fitted[1]?.italic).toBe(true);
    });

    test('returns everything when the row already fits', () => {
        const segments: Segment[] = [
            { text: 'a', priority: 1 },
            { text: 'b', priority: 2 },
        ];
        expect(fitSegments(segments, 80, ' ')).toEqual(segments);
    });

    test('returns an empty row when nothing fits', () => {
        expect(fitSegments([{ text: 'wide', priority: 1 }], 2, ' ')).toEqual(
            [],
        );
    });

    test('returns an empty row for a width that is not positive and finite', () => {
        const segments: Segment[] = [{ text: 'a', priority: 1 }];
        for (const columns of [Number.NaN, Infinity, -Infinity, 0, -5]) {
            expect(fitSegments(segments, columns, ' ')).toEqual([]);
        }
    });

    test('drops the rightmost of equal priorities first', () => {
        const segments: Segment[] = [
            { text: 'aaaa', priority: 1 },
            { text: 'bbbb', priority: 1 },
            { text: 'cccc', priority: 1 },
        ];
        const fitted = fitSegments(segments, 9, '|');
        expect(fitted.map((segment) => segment.text)).toEqual(['aaaa', 'bbbb']);
    });
});
