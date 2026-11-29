/**
 * Status line grid: shared group columns, right-group dropping, row order and
 * widths, checked at 80, 110, 144 and 200 columns by display width.
 */
import { describe, expect, test } from 'claude-code/testing';

import { LABEL_WIDTH } from '../src/render/groups';
import type { Cell } from '../src/render/layout';
import { displayWidth } from '../src/render/width';
import {
    buildGrid,
    dotted,
    span,
    spaced,
} from '../src/surfaces/statusline/grid';
import type { GridRow } from '../src/surfaces/statusline/grid';

const WIDTHS = [80, 110, 144, 200];
const PREFIX = 2 + LABEL_WIDTH;

function lineText(cells: readonly Cell[]): string {
    return cells.map((cell) => cell.text).join('');
}

function words(text: string, count: number): Cell[][] {
    return Array.from({ length: count }, (_, index) => [
        span(`${text}${String(index)}`, 'text'),
    ]);
}

function makeRows(): GridRow[] {
    return [
        {
            label: 'model',
            groups: [
                dotted(words('alpha', 3)),
                spaced(words('branch', 3)),
                dotted(words('review', 2)),
                dotted(words('detail', 3)),
            ],
        },
        {
            label: 'tokens',
            groups: [
                dotted(words('in', 3)),
                dotted(words('money', 2)),
                spaced(words('lines', 2)),
                dotted(words('wall', 2)),
            ],
        },
        {
            label: 'cache',
            groups: [
                dotted(words('warm', 3)),
                dotted(words('read', 2)),
                [span('if cold re-caches 182k', 'warn')],
                dotted(words('miss', 2)),
            ],
        },
    ];
}

function startOf(line: string, fact: string): number {
    return displayWidth(line.slice(0, line.indexOf(fact)));
}

describe('buildGrid', () => {
    test('labels the rows model, tokens and cache after an indent', () => {
        const lines = buildGrid(makeRows(), 200, 3).map((item) =>
            lineText(item),
        );
        expect(lines[0]).toStartWith('  model   ');
        expect(lines[1]).toStartWith('  tokens  ');
        expect(lines[2]).toStartWith('  cache   ');
    });

    test('starts each group at one column in every row at 200 columns', () => {
        const lines = buildGrid(makeRows(), 200, 3).map((item) =>
            lineText(item),
        );
        const second = ['branch0', 'money0', 'read0'];
        const third = ['review0', 'lines0', 'if cold'];
        const fourth = ['detail0', 'wall0', 'miss0'];
        for (const facts of [second, third, fourth]) {
            const starts = facts.map((fact, row) =>
                startOf(lines[row] ?? '', fact),
            );
            expect(new Set(starts).size).toBe(1);
        }
    });

    test('keeps three spaces at least between groups', () => {
        for (const columns of WIDTHS) {
            const lines = buildGrid(makeRows(), columns, 3).map((item) =>
                lineText(item),
            );
            for (const line of lines) {
                expect(line).toMatch(/\d {3,}[a-z]/u);
            }
        }
    });

    test('never draws a line wider than the window', () => {
        for (const columns of [PREFIX, 30, 50, 60, ...WIDTHS]) {
            for (const line of buildGrid(makeRows(), columns, 3)) {
                expect(displayWidth(lineText(line))).toBeLessThanOrEqual(
                    columns,
                );
            }
        }
    });

    test('draws a fourth group from 144 columns only', () => {
        const at110 = buildGrid(makeRows(), 110, 3)
            .map((item) => lineText(item))
            .join('\n');
        const at143 = buildGrid(makeRows(), 143, 3)
            .map((item) => lineText(item))
            .join('\n');
        const at200 = buildGrid(makeRows(), 200, 3)
            .map((item) => lineText(item))
            .join('\n');
        expect(at110).not.toContain('detail0');
        expect(at143).not.toContain('detail0');
        expect(at200).toContain('detail0');
        expect(at200).toContain('miss0');
    });

    test('drops the right group from all rows together, then the middle', () => {
        const widths = [];
        for (let columns = 200; columns >= PREFIX; columns -= 1) {
            const text = buildGrid(makeRows(), columns, 3).map((item) =>
                lineText(item),
            );
            const hasThird = text.every((line, row) =>
                line.includes(['review0', 'lines0', 'if cold'][row] ?? '?'),
            );
            const hasSecond = text.every((line, row) =>
                line.includes(['branch0', 'money0', 'read0'][row] ?? '?'),
            );
            const noneThird = text.every(
                (line, row) =>
                    !line.includes(
                        ['review0', 'lines0', 'if cold'][row] ?? '?',
                    ),
            );
            expect(hasThird || noneThird).toBe(true);
            widths.push({ hasThird, hasSecond });
        }
        const firstWithoutThird = widths.findIndex((entry) => !entry.hasThird);
        const firstWithoutSecond = widths.findIndex(
            (entry) => !entry.hasSecond,
        );
        expect(firstWithoutThird).toBeGreaterThan(-1);
        expect(firstWithoutSecond).toBeGreaterThan(firstWithoutThird);
        for (const entry of widths.slice(firstWithoutThird)) {
            expect(entry.hasThird).toBe(false);
        }
    });

    test('never cuts a fact in the first group', () => {
        for (let columns = PREFIX; columns <= 60; columns += 1) {
            for (const line of buildGrid(makeRows(), columns, 3)) {
                const text = lineText(line).slice(PREFIX);
                expect(text).not.toMatch(/ · $/u);
                const words = text
                    .split(/[ ·]+/u)
                    .filter((word) => word !== '');
                for (const word of words) {
                    expect(word).toMatch(
                        /^([a-z]+\d|if|cold|re-caches|182k)$/u,
                    );
                }
            }
        }
    });

    test('keeps model, then cache, then tokens as rows are limited', () => {
        const labels = (limit: number): string[] =>
            buildGrid(makeRows(), 200, limit).map((line) =>
                lineText(line).slice(0, PREFIX).trim(),
            );
        expect(labels(3)).toEqual(['model', 'tokens', 'cache']);
        expect(labels(2)).toEqual(['model', 'cache']);
        expect(labels(1)).toEqual(['model']);
        expect(labels(0)).toEqual([]);
    });

    test('skips a group that no row holds', () => {
        const rows = makeRows().map((row) => ({
            ...row,
            groups: [row.groups[0] ?? [], [], row.groups[2] ?? []],
        }));
        const lines = buildGrid(rows, 200, 3).map((item) => lineText(item));
        expect(lines[0]).toContain('alpha2     review0');
    });
});
