/**
 * Box top border and the tab hotkeys. While the box is open the four tabs are
 * drawn once, in the top border: the selected one as a bracket badge, the
 * others as a digit and a name, shrinking to bare digits when the window is
 * narrow. The hotkey Buttons stay mounted beside the border, drawn zero wide,
 * so keys 1 to 4 keep working. While the box is closed the band row carries
 * the Buttons and bandWidth reserves their room.
 */
import type { ElementTable, RenderElement } from 'claude-code';

import type { HudState } from '../adapter/state';
import { MARKS } from '../palette/glyphs';
import type { ColorRole } from '../palette/themes';
import { titledTop } from '../render/frame';
import type { Cell } from '../render/layout';
import { displayWidth } from '../render/width';

import { PANE_TABS, selectTab } from './pane';
import type { PaneTab, PaneTabInfo } from './pane';

const PRIORITY = 1;
const TAB_GAP = '  ';
const COLUMN_GAP = 2;
const HOTKEY_SEPARATOR = ': ';

export type TabStyle = 'full' | 'digits';

export interface BoxTop {
    cells: Cell[];
    hasTabs: boolean;
}

interface TopRequest {
    tab: PaneTab;
    width: number;
    title: string;
    style: TabStyle;
}

function cell(text: string, role: ColorRole): Cell {
    return { text, priority: PRIORITY, role };
}

function shortTitle(tab: PaneTab): string {
    const label = PANE_TABS.find((info) => info.tab === tab)?.label ?? tab;
    return label.toLowerCase();
}

function titleOf(tab: PaneTab): string {
    if (tab === 'tools') {
        return `tools ${MARKS.dot} live ${MARKS.dot} all agents`;
    }
    return shortTitle(tab);
}

function tabText(info: PaneTabInfo, style: TabStyle, selected: PaneTab) {
    const name = style === 'full' ? `${info.key} ${info.label}` : info.key;
    return info.tab === selected ? `[${name}]` : name;
}

function tabCells(selected: PaneTab, style: TabStyle): Cell[] {
    const cells: Cell[] = [];
    for (const info of PANE_TABS) {
        if (cells.length > 0) {
            cells.push(cell(TAB_GAP, 'dim'));
        }
        const isSelected = info.tab === selected;
        const role: ColorRole = isSelected ? 'accent' : 'dim';
        cells.push(cell(tabText(info, style, selected), role));
    }
    return cells;
}

function topWith(request: TopRequest): BoxTop {
    const tail = tabCells(request.tab, request.style);
    const title = [cell(request.title, 'text')];
    const cells = titledTop(title, tail, request.width);
    const first = tail[0];
    const hasTabs = first !== undefined && cells.includes(first);
    return { cells, hasTabs };
}

/**
 * The top border of the box as cells, exactly `width` wide: the full title
 * and the full tabs, else the tab name as title, else bare digits.
 */
export function boxTop(tab: PaneTab, width: number): BoxTop {
    const options: Array<[string, TabStyle]> = [
        [titleOf(tab), 'full'],
        [shortTitle(tab), 'full'],
    ];
    for (const [title, style] of options) {
        const top = topWith({ tab, width, title, style });
        if (top.hasTabs) {
            return top;
        }
    }
    return topWith({ tab, width, title: shortTitle(tab), style: 'digits' });
}

/**
 * The four tab hotkey Buttons in a row Box zero columns wide and clipped, so
 * they take keys 1 to 4 and draw nothing: the border already shows the tabs.
 */
export function hiddenTabKeys(
    table: ElementTable,
    state: Pick<HudState, 'pane'>,
): RenderElement {
    const buttons = PANE_TABS.map((info) =>
        table.Button({
            key: info.key,
            label: info.label,
            hotkey: info.key,
            plain: true,
            onPress: () => selectTab(state, info.tab),
        }),
    );
    return table.Box({
        flexDirection: 'row',
        width: 0,
        overflow: 'hidden',
        children: buttons,
    });
}

/**
 * Columns left for the band row's own cells while the box is closed: the
 * body less the four labelled Buttons and their gaps.
 */
export function bandWidth(bodyColumns: number): number {
    const separator = displayWidth(HOTKEY_SEPARATOR);
    const labels = PANE_TABS.reduce(
        (sum, info) =>
            sum + displayWidth(info.key) + separator + displayWidth(info.label),
        0,
    );
    const gaps = PANE_TABS.length * COLUMN_GAP;
    return Math.max(0, bodyColumns - labels - gaps);
}
