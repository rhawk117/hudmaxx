/**
 * Gauge cells: fill, the auto-compact marker, the dim tail and bad input.
 */
import { describe, expect, test } from 'claude-code/testing';

import { gaugeCells, zoneRole } from '../src/render/gauge';

function texts(cells: Array<{ text: string }>): string {
    return cells.map((cell) => cell.text).join('');
}

describe('gaugeCells', () => {
    test('draws fill, empty cells and the marker at its cell', () => {
        const cells = gaugeCells(62, 14, { markerPercent: 95, fillRole: 'ok' });
        expect(texts(cells)).toBe('████████░░░░░·');
        expect(cells[0]?.role).toBe('ok');
        expect(cells[13]?.role).toBe('warn');
    });

    test('dims the cells after the marker', () => {
        const cells = gaugeCells(10, 10, { markerPercent: 50, fillRole: 'ok' });
        expect(texts(cells)).toBe('█░░░·░░░░░');
        expect(cells[4]?.role).toBe('warn');
        expect(cells.slice(5).every((cell) => cell.role === 'dim')).toBe(true);
        expect(cells[2]?.role).toBe('border');
    });

    test('draws the marker cell filled once the fill reaches it', () => {
        const cells = gaugeCells(100, 10, {
            markerPercent: 50,
            fillRole: 'bad',
        });
        expect(texts(cells)).toBe('██████████');
        expect(cells.every((cell) => cell.role === 'bad')).toBe(true);
    });

    test('draws only filled and empty cells without a marker', () => {
        const cells = gaugeCells(50, 4, {
            markerPercent: null,
            fillRole: 'ok',
        });
        expect(texts(cells)).toBe('██░░');
        expect(cells[3]?.role).toBe('border');
    });

    test('clamps a percent that is out of range or not finite', () => {
        const options = { markerPercent: null, fillRole: 'ok' } as const;
        expect(texts(gaugeCells(-5, 3, options))).toBe('░░░');
        expect(texts(gaugeCells(250, 3, options))).toBe('███');
        expect(texts(gaugeCells(Number.NaN, 3, options))).toBe('░░░');
        expect(texts(gaugeCells(Infinity, 3, options))).toBe('░░░');
    });

    test('gives an empty gauge for a width that is not a positive integer', () => {
        const options = { markerPercent: 50, fillRole: 'ok' } as const;
        expect(gaugeCells(50, 0, options)).toEqual([]);
        expect(gaugeCells(50, -3, options)).toEqual([]);
        expect(gaugeCells(50, 2.5, options)).toEqual([]);
        expect(gaugeCells(50, Number.NaN, options)).toEqual([]);
    });

    test('clamps the marker into the bar', () => {
        const low = gaugeCells(0, 4, { markerPercent: -10, fillRole: 'ok' });
        expect(texts(low)).toBe('·░░░');
        const high = gaugeCells(0, 4, { markerPercent: 400, fillRole: 'ok' });
        expect(texts(high)).toBe('░░░·');
    });
});

describe('zoneRole', () => {
    test('ends a full bar in pink at widths 4, 8, 16 and 24', () => {
        for (const width of [4, 8, 16, 24]) {
            const roles = Array.from({ length: width }, (_, index) =>
                zoneRole(index, width),
            );
            expect(roles[0]).toBe('green');
            expect(roles.at(-1)).toBe('pink');
            expect(roles.includes('red')).toBe(width >= 8);
        }
    });

    test('runs green, amber, red, pink across a 16 cell bar', () => {
        expect(zoneRole(7, 16)).toBe('green');
        expect(zoneRole(8, 16)).toBe('amber');
        expect(zoneRole(12, 16)).toBe('red');
        expect(zoneRole(15, 16)).toBe('pink');
    });
});
