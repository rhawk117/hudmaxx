/**
 * Box top border at 80, 110, 144 and 200 columns: exact width, the badge on
 * the selected tab, and the shortening order at 80 columns.
 */
import { describe, expect, test } from 'claude-code/testing';

import type { Cell } from '../src/render/layout';
import { displayWidth } from '../src/render/width';
import { bandWidth, boxTop } from '../src/surfaces/box_top';
import type { PaneTab } from '../src/surfaces/pane';

const WIDTHS = [80, 110, 144, 200];
const TABS: PaneTab[] = ['tools', 'cache', 'agents', 'limits'];

function text(cells: Cell[]): string {
    return cells.map((entry) => entry.text).join('');
}

describe('boxTop', () => {
    test('is exactly the window wide for every tab and width', () => {
        for (const width of WIDTHS) {
            for (const tab of TABS) {
                expect(displayWidth(text(boxTop(tab, width).cells))).toBe(
                    width,
                );
            }
        }
    });

    test('shows the full title and all four tabs at 144 columns', () => {
        const top = text(boxTop('tools', 144).cells);
        expect(top).toContain('tools · live · all agents');
        expect(top).toContain('[1 Tools]');
        expect(top).toContain('2 Cache');
        expect(top).toContain('3 Agents');
        expect(top).toContain('4 Limits');
    });

    test('shortens the title to the tab name before the tabs shrink', () => {
        const top = boxTop('tools', 60);
        const line = text(top.cells);
        expect(top.hasTabs).toBe(true);
        expect(line).not.toContain('all agents');
        expect(line).toContain('[1 Tools]');
    });

    test('shrinks the tabs to bare digits when the title is short already', () => {
        const top = boxTop('agents', 40);
        const line = text(top.cells);
        expect(top.hasTabs).toBe(true);
        expect(displayWidth(line)).toBe(40);
        expect(line).toContain('[3]');
        expect(line).not.toContain('Cache');
    });
});

describe('bandWidth', () => {
    test('reserves room for the four labelled hotkeys', () => {
        expect(bandWidth(100)).toBe(100 - 34 - 8);
    });
});
