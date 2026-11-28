/**
 * Cell painting: the theme colour for the role, with bold and italic kept.
 */
import { describe, expect, test } from 'claude-code/testing';

import { DEFAULT_THEME_ID, resolveTheme } from '../src/palette/themes';
import type { Cell } from '../src/render/layout';
import { paintCells } from '../src/render/paint';

const THEME = resolveTheme(DEFAULT_THEME_ID);

describe('paintCells', () => {
    test('looks the role up in the theme', () => {
        const cells: Cell[] = [{ text: 'a', priority: 0, role: 'dim' }];
        expect(paintCells(cells, THEME)).toEqual([
            { text: 'a', color: THEME.colors.dim },
        ]);
    });

    test('keeps bold and italic', () => {
        const cells: Cell[] = [
            { text: 'b', priority: 0, role: 'text', bold: true },
            { text: 'i', priority: 0, role: 'text', italic: true },
            { text: 'n', priority: 0, role: 'text', bold: false },
        ];
        expect(paintCells(cells, THEME)).toEqual([
            { text: 'b', color: THEME.colors.text, weight: 'bold' },
            { text: 'i', color: THEME.colors.text, italic: true },
            { text: 'n', color: THEME.colors.text },
        ]);
    });
});
