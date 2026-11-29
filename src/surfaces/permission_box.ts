/**
 * Permission explainer: a red single-border box drawn under the transcript row
 * of the call that waits for a person. Rows are one fact each behind a dim
 * label (does, why, writes, seen, caller) and exist only when the view holds
 * the data; the last row always says that approval stays with Claude Code.
 * The title is laid over the top border by an absolute header Box, because
 * Box has no border-title prop. Builders are pure: the view carries every
 * fact, including the clock reading.
 */
import type { RenderElement, ResolveInput } from 'claude-code';

import type { ColoredSpan, Ui } from '../adapter/ui';
import { BOX, MARKS, toolGlyph } from '../palette/glyphs';
import type { GlyphSet } from '../palette/glyphs';
import type { Theme } from '../palette/themes';
import { stripControl } from '../render/clean';
import { formatDuration } from '../render/format';
import { titledTop } from '../render/frame';
import { LABEL_WIDTH, labelledRow } from '../render/groups';
import type { Group } from '../render/groups';
import type { Cell } from '../render/layout';
import { displayWidth, truncate } from '../render/width';
import { TOOL } from '../signals/tool_names';

export type Risk = 'low' | 'medium' | 'high';

export interface PermissionView {
    tool: string;
    summary: string;
    reason: string | null;
    rule: string | null;
    touches: readonly string[];
    usesNetwork: boolean;
    risk: Risk;
    seenCount: number;
    seenLastAt: number | null;
    agentName: string | null;
    now: number;
    glyphs: GlyphSet;
}

export interface PermissionBoxArgs {
    ui: Ui;
    e: ResolveInput;
    view: PermissionView;
    theme: Theme;
    columns: number;
}

export interface PendingPermission {
    toolUseId: string;
}

export interface PendingCall {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
    tool_use_id?: string;
    tool: string;
    isRunning: boolean;
}

const RULE_PREFIX = 'rule: ';
const TITLE = 'why this needs you';
const APPROVAL = 'Approval stays with Claude Code';
const WRAPPER_TOOLS: readonly string[] = ['REPL', 'Code'];
const CORNERS = new RegExp(`^${BOX.topLeft}|${BOX.topRight}$`, 'u');
const BORDER_SIDES = 2;
const INSET = 4;
const TAIL_FRAME = 9;
const GROUP_GAP_WIDTH = 3;
const PATH_SEPARATOR = ', ';
const RISK_ROLE = { low: 'ok', medium: 'warn', high: 'bad' } as const;

function cell(text: string, role: Cell['role']): Cell {
    return { text, priority: 1, role };
}

function oneLine(text: string): string {
    return stripControl(text).trim();
}

function group(...cells: Cell[]): Group {
    return { cells, priority: 1 };
}

function bodyWidth(columns: number): number {
    return columns - INSET - LABEL_WIDTH;
}

function groupsWidth(groups: readonly Group[]): number {
    const widths = groups.flatMap((entry) =>
        entry.cells.map((part) => displayWidth(part.text)),
    );
    const gaps = Math.max(0, groups.length - 1) * GROUP_GAP_WIDTH;
    return widths.reduce((sum, width) => sum + width, 0) + gaps;
}

function doesRow(view: PermissionView, columns: number): Cell[] {
    const mark = toolGlyph(view.tool, view.glyphs);
    const tool = cell(`${mark.glyph} ${view.tool}`, mark.role);
    const summary = oneLine(view.summary);
    if (summary === '') {
        return labelledRow('does', [group(tool)], columns - INSET);
    }
    const room =
        bodyWidth(columns) - groupsWidth([group(tool)]) - GROUP_GAP_WIDTH;
    const shown = cell(truncate(summary, room), 'text');
    return labelledRow('does', [group(tool), group(shown)], columns - INSET);
}

function whyRow(view: PermissionView, columns: number): Cell[] {
    const reason = oneLine(view.reason ?? '');
    if (reason === '') {
        return [];
    }
    const shown = cell(truncate(reason, bodyWidth(columns)), 'text');
    return labelledRow('why', [group(shown)], columns - INSET);
}

function pathsText(paths: readonly string[], room: number): string {
    for (let shown = paths.length; shown >= 0; shown -= 1) {
        const listed = paths.slice(0, shown).join(PATH_SEPARATOR);
        const hidden = paths.length - shown;
        const counted = hidden === 0 ? '' : `+${String(hidden)}`;
        const text = [listed, counted].filter((part) => part !== '').join(' ');
        if (displayWidth(text) <= room) {
            return text;
        }
    }
    return '';
}

function writesRow(view: PermissionView, columns: number): Cell[] {
    const network = cell(
        `network ${view.usesNetwork ? 'yes' : 'none'}`,
        'text',
    );
    const risk = cell(`risk ${view.risk}`, RISK_ROLE[view.risk]);
    const fixed = [group(network), group(risk)];
    const room = bodyWidth(columns) - groupsWidth(fixed) - GROUP_GAP_WIDTH;
    const paths = pathsText(view.touches.map(oneLine), room);
    const groups =
        paths === '' ? fixed : [group(cell(paths, 'text')), ...fixed];
    return labelledRow('writes', groups, columns - INSET);
}

function seenRow(view: PermissionView, columns: number): Cell[] {
    if (view.seenCount <= 0) {
        return [];
    }
    const count = String(view.seenCount);
    const parts = [cell(`ran ${count}${MARKS.times} this session`, 'text')];
    if (view.seenLastAt !== null) {
        const gone = Math.max(0, view.now - view.seenLastAt);
        const ago = `last ${formatDuration(gone)} ago`;
        parts.push(cell(ago, 'dim'));
    }
    return labelledRow('seen', [group(...parts)], columns - INSET);
}

function callerRow(view: PermissionView, columns: number): Cell[] {
    const name = oneLine(view.agentName ?? '');
    if (name === '') {
        return [];
    }
    const shown = cell(truncate(name, bodyWidth(columns)), 'text');
    return labelledRow('caller', [group(shown)], columns - INSET);
}

/**
 * One row of cells per fact, each at most columns - 4 wide (the border and
 * one space of padding on both sides). Only the does and why text is cut,
 * with an ellipsis; paths that do not fit become "+N".
 */
export function permissionRows(
    view: PermissionView,
    columns: number,
): Cell[][] {
    const rows = [
        doesRow(view, columns),
        whyRow(view, columns),
        writesRow(view, columns),
        seenRow(view, columns),
        callerRow(view, columns),
    ];
    const present = rows.filter((row) => row.length > 0);
    return [...present, [cell(APPROVAL, 'dim')]];
}

/**
 * The top border without its corners: exactly columns - 2 wide, so the
 * header laid over the border fits between the two corners.
 */
export function permissionTitle(view: PermissionView, columns: number): Cell[] {
    const mark = toolGlyph(TOOL.agent, view.glyphs).glyph;
    const title = [cell(`${mark} ${TITLE}`, 'bad')];
    const rule = oneLine(view.rule ?? '');
    let tail: Cell[] = [];
    if (rule !== '') {
        const room = columns - TAIL_FRAME - displayWidth(title[0]?.text ?? '');
        const suffix = ` ${MARKS.arrow} ask`;
        const fits = room - displayWidth(RULE_PREFIX) - displayWidth(suffix);
        const named = truncate(rule, fits);
        tail = [cell(`${RULE_PREFIX}${named}${suffix}`, 'dim')];
    }
    return titledTop(title, tail, columns).map((part) => ({
        ...part,
        text: part.text.replace(CORNERS, ''),
    }));
}

function paint(cells: readonly Cell[], theme: Theme): ColoredSpan[] {
    return cells.map((part) => ({
        text: part.text,
        color: theme.colors[part.role],
    }));
}

/**
 * The wrapper holds the bordered box of rows, then the absolute header Box
 * with the title (top 0, left 1) as its later sibling.
 */
export function permissionBox(args: PermissionBoxArgs): RenderElement {
    const { ui, e, view, theme, columns } = args;
    const elements = ui.elements(e);
    const rows = permissionRows(view, columns).map((row) =>
        ui.line(e, paint(row, theme)),
    );
    const card = elements.Box({
        flexDirection: 'column',
        borderStyle: 'single',
        borderColor: theme.colors.bad,
        paddingX: 1,
        children: rows,
    });
    const header = elements.Box({
        position: 'absolute',
        top: 0,
        left: 1,
        width: columns - BORDER_SIDES,
        children: [ui.line(e, paint(permissionTitle(view, columns), theme))],
    });
    return elements.Box({ flexDirection: 'column', children: [card, header] });
}

/**
 * True when the call list holds the call the prompt is for: a call with the
 * pending id, or, when none has it, a running wrapper call (Code Mode shows
 * the inner call's prompt under the wrapper's row).
 */
export function holdsPending(
    pending: PendingPermission,
    calls: readonly PendingCall[],
): boolean {
    if (calls.some((call) => call.tool_use_id === pending.toolUseId)) {
        return true;
    }
    return calls.some(
        (call) => call.isRunning && WRAPPER_TOOLS.includes(call.tool),
    );
}
