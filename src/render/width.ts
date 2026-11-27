/**
 * Display width of plain text in terminal columns, with truncate and pad helpers.
 * Pure and dependency free: callers pass text without escape codes.
 */

import { ELLIPSIS } from '../palette/glyphs';

type Range = readonly [first: number, last: number];

const ZERO_WIDTH_RANGES: readonly string[] = [
    '0300-036f',
    '0483-0489',
    '0591-05bd',
    '0610-061a',
    '064b-065f',
    '1160-11ff',
    '200b-200f',
    '2028-202e',
    '2060-2064',
    '20d0-20ff',
    'fe00-fe0f',
    'fe20-fe2f',
    'feff-feff',
    'e0100-e01ef',
];

const WIDE_RANGES: readonly string[] = [
    '1100-115f',
    '231a-231b',
    '23e9-23ec',
    '25fd-25fe',
    '2614-2615',
    '2648-2653',
    '267f-267f',
    '2693-2693',
    '26a1-26a1',
    '26aa-26ab',
    '26bd-26be',
    '26c4-26c5',
    '26ce-26ce',
    '26d4-26d4',
    '26ea-26ea',
    '26f2-26f3',
    '26f5-26f5',
    '26fa-26fa',
    '26fd-26fd',
    '2705-2705',
    '270a-270b',
    '2728-2728',
    '274c-274c',
    '274e-274e',
    '2753-2755',
    '2757-2757',
    '2795-2797',
    '27b0-27b0',
    '27bf-27bf',
    '2b1b-2b1c',
    '2b50-2b50',
    '2b55-2b55',
    '2e80-303e',
    '3041-33ff',
    '3400-4dbf',
    '4e00-9fff',
    'a000-a4cf',
    'a960-a97f',
    'ac00-d7a3',
    'f900-faff',
    'fe30-fe6f',
    'ff00-ff60',
    'ffe0-ffe6',
    '1f004-1f004',
    '1f0cf-1f0cf',
    '1f18e-1f18e',
    '1f191-1f19a',
    '1f200-1f64f',
    '1f680-1f6ff',
    '1f7e0-1f7eb',
    '1f900-1f9ff',
    '1fa70-1faff',
    '20000-3fffd',
];

const CONTROL_PATTERN = /\p{Cc}/u;
const WIDE_COLUMNS = 2;

function parseRanges(encoded: readonly string[]): Range[] {
    return encoded.map((pair) => {
        const [first = '0', last = '0'] = pair.split('-');
        return [Number(`0x${first}`), Number(`0x${last}`)];
    });
}

const ZERO_WIDTH = parseRanges(ZERO_WIDTH_RANGES);
const WIDE = parseRanges(WIDE_RANGES);

function inRanges(codePoint: number, ranges: readonly Range[]): boolean {
    return ranges.some(
        ([first, last]) => codePoint >= first && codePoint <= last,
    );
}

function charWidth(glyph: string, codePoint: number): number {
    if (CONTROL_PATTERN.test(glyph) || inRanges(codePoint, ZERO_WIDTH)) {
        return 0;
    }
    if (inRanges(codePoint, WIDE)) {
        return WIDE_COLUMNS;
    }
    return 1;
}

const ZERO_WIDTH_JOINER = 0x200d;

function glyphWidth(glyph: string): number {
    return charWidth(glyph, glyph.codePointAt(0) ?? 0);
}

function joinsPrevious(codePoint: number, previous: number): boolean {
    return previous === ZERO_WIDTH_JOINER || inRanges(codePoint, ZERO_WIDTH);
}

/**
 * Splits text into clusters: a base glyph with its combining marks, and any
 * glyph joined to it by a zero-width joiner.
 */
function clusters(text: string): string[] {
    const groups: string[][] = [];
    let previous = 0;
    for (const glyph of text) {
        const codePoint = glyph.codePointAt(0) ?? 0;
        const group = groups.at(-1);
        if (group && joinsPrevious(codePoint, previous)) {
            group.push(glyph);
        } else {
            groups.push([glyph]);
        }
        previous = codePoint;
    }
    return groups.map((group) => group.join(''));
}

export function displayWidth(text: string): number {
    let total = 0;
    for (const cluster of clusters(text)) {
        total += glyphWidth(cluster);
    }
    return total;
}

export function truncate(text: string, columns: number): string {
    if (!Number.isFinite(columns) || columns <= 0) {
        return '';
    }
    if (displayWidth(text) <= columns) {
        return text;
    }
    const budget = columns - displayWidth(ELLIPSIS);
    let kept = '';
    let used = 0;
    for (const cluster of clusters(text)) {
        const width = glyphWidth(cluster);
        if (used + width > budget) {
            break;
        }
        kept += cluster;
        used += width;
    }
    return kept + ELLIPSIS;
}

function gap(text: string, columns: number): string {
    return ' '.repeat(Math.max(0, columns - displayWidth(text)));
}

export function padEnd(text: string, columns: number): string {
    return text + gap(text, columns);
}

export function padStart(text: string, columns: number): string {
    return gap(text, columns) + text;
}
