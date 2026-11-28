// oxlint-disable max-lines -- the pure tree builders and the Bash colouring share one module; a split needs a new file outside this task
/**
 * Tool tree: a run of tool calls as a connected tree inside a box. The top
 * border carries "N calls · M failed" with the time span as its tail; every
 * call sits on a rail, a failed call's first error line hangs under it, and
 * a subagent's calls hang under the Agent row that started it. Pure: plain
 * data and a width in, rows of cells out, every row exactly `width` wide.
 * Counts include the calls of subagents; the tree has no thought rows.
 */
import { faceFor } from '../palette/faces';
import type { GlyphSet } from '../palette/glyphs';
import {
    AGENT_BAR,
    MARKS,
    TREE_GLYPHS,
    statusGlyph,
    toolGlyph,
} from '../palette/glyphs';
import type { ColorRole } from '../palette/themes';
import { twinkle } from '../render/animate';
import { formatDuration } from '../render/format';
import { plainBottom, titledTop } from '../render/frame';
import type { Cell } from '../render/layout';
import { stripControl } from '../render/clean';
import { lexBash } from '../render/lex_bash';
import type { SpanRole } from '../render/lex_bash';
import { displayWidth, padEnd, truncate } from '../render/width';

import { agentTypeRole } from './agent_row';

export type TreeState = 'running' | 'ok' | 'failed';

export interface TreeAgent {
    name: string;
    type: string;
    model: string;
    contextPercent: number | null;
    description: string;
    calls: readonly TreeCall[];
}

export interface TreeCall {
    tool: string;
    target: string;
    state: TreeState;
    result: string;
    durationMs: number | null;
    elapsedMs: number;
    error: string | null;
    agent: TreeAgent | null;
}

export interface ToolTreeInput {
    calls: readonly TreeCall[];
    glyphs: GlyphSet;
    frame: number;
    fromMs: number | null;
    toMs: number | null;
}

interface CallLine {
    kind: 'call';
    rail: string;
    icon: Cell;
    name: Cell;
    target: Cell[];
    result: string;
    mark: Cell;
}

interface ErrorLine {
    kind: 'error';
    rail: string;
    text: string;
}

type Line = CallLine | ErrorLine;

interface Layout {
    left: number;
    target: number;
    result: number;
    mark: number;
}

const PRIORITY = 1;
const TEE = TREE_GLYPHS.tee;
const CORNER = TREE_GLYPHS.corner;
const PIPE = TREE_GLYPHS.pipe;
const BLANK = '   ';
const SEPARATOR = ` ${MARKS.dot} `;
const GAP = 2;
const GLYPH_WIDTH = 2;
const MIN_TARGET = 12;
const SIDE_WIDTH = 4;
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const SECOND_DIGITS = 2;
const AGENT_TOOL = 'Agent';
const BASH_TOOL = 'Bash';
const ELLIPSIS = '…';

/** A command longer than this is cut before it is lexed. */
export const MAX_COMMAND = 2000;

/**
 * The colour role that paints each lexer role. It is the same colour the
 * theme's own syntax table holds, so cells keep the plain colour-role shape
 * every row painter reads; a test pins it against every theme.
 */
export const SYNTAX_COLOR: Readonly<Record<SpanRole, ColorRole>> = {
    command: 'toolRead',
    flag: 'toolGrep',
    string: 'ok',
    variable: 'warn',
    number: 'warning',
    operator: 'toolWeb',
    keyword: 'toolAgent',
    comment: 'dim',
    plain: 'text',
};

function cell(text: string, role: ColorRole): Cell {
    return { text: stripControl(text), priority: PRIORITY, role };
}

function textOf(cells: readonly Cell[]): string {
    return cells.map((entry) => entry.text).join('');
}

function cellsWidth(cells: readonly Cell[]): number {
    return displayWidth(textOf(cells));
}

/**
 * The command as coloured cells: cut to MAX_COMMAND, then lexed. Joining the
 * cell texts gives back the cut command, each control character a space.
 */
export function bashCells(command: string): Cell[] {
    return lexBash(command.slice(0, MAX_COMMAND)).map((span) =>
        cell(span.text, SYNTAX_COLOR[span.role]),
    );
}

/**
 * Cuts the cells to the budget the way truncate cuts their joined text: the
 * kept prefix keeps each cell's colour and the ellipsis is a cell of its own,
 * so the engine cannot wrap it away from the text it ends. No cell is split
 * inside a character.
 */
function clipCells(cells: readonly Cell[], budget: number): Cell[] {
    const room = Math.max(0, budget);
    if (cellsWidth(cells) <= room) {
        return [...cells];
    }
    const cut = truncate(textOf(cells), room);
    if (cut === '') {
        return [];
    }
    let left = cut.length - ELLIPSIS.length;
    const kept: Cell[] = [];
    for (const entry of cells) {
        if (left <= 0) {
            break;
        }
        kept.push({ ...entry, text: entry.text.slice(0, left) });
        left -= entry.text.length;
    }
    const first = cells[0];
    if (first === undefined) {
        return [];
    }
    const last = kept.at(-1) ?? first;
    return [...kept, { ...last, text: ELLIPSIS }];
}

function fillCells(cells: readonly Cell[], size: number): Cell[] {
    const clipped = clipCells(cells, size);
    const short = size - cellsWidth(clipped);
    if (short <= 0) {
        return clipped;
    }
    return [...clipped, cell(' '.repeat(short), 'text')];
}

function formatElapsed(ms: number): string {
    const total = Math.floor(Math.max(0, ms) / MS_PER_SECOND);
    const minutes = Math.floor(total / SECONDS_PER_MINUTE);
    const seconds = String(total % SECONDS_PER_MINUTE);
    return `${String(minutes)}:${seconds.padStart(SECOND_DIGITS, '0')}`;
}

function countCalls(calls: readonly TreeCall[]): {
    all: number;
    failed: number;
} {
    let all = 0;
    let failed = 0;
    for (const call of calls) {
        const inner = countCalls(call.agent?.calls ?? []);
        all += 1 + inner.all;
        failed += (call.state === 'failed' ? 1 : 0) + inner.failed;
    }
    return { all, failed };
}

function titleCells(calls: readonly TreeCall[]): Cell[] {
    const count = countCalls(calls);
    const noun = count.all === 1 ? 'call' : 'calls';
    const cells = [cell(`${String(count.all)} ${noun}`, 'text')];
    if (count.failed > 0) {
        cells.push(
            cell(SEPARATOR, 'dim'),
            cell(`${String(count.failed)} failed`, 'bad'),
        );
    }
    return cells;
}

function tailCells(input: ToolTreeInput): Cell[] {
    if (input.fromMs === null || input.toMs === null) {
        return [];
    }
    const span = `${formatElapsed(input.fromMs)} to ${formatElapsed(input.toMs)}`;
    return [cell(span, 'dim')];
}

function resultText(call: TreeCall): string {
    if (call.state === 'running') {
        return `running ${formatDuration(call.elapsedMs)}`;
    }
    const duration =
        call.durationMs === null ? '' : formatDuration(call.durationMs);
    return [stripControl(call.result), duration]
        .filter((part) => part !== '')
        .join(SEPARATOR);
}

function iconCell(call: TreeCall, input: ToolTreeInput): Cell {
    if (call.state === 'running') {
        return cell(twinkle(input.frame), 'warn');
    }
    const glyph = toolGlyph(call.tool, input.glyphs);
    return cell(glyph.glyph, glyph.role);
}

function markCell(call: TreeCall, input: ToolTreeInput): Cell {
    if (call.state === 'running') {
        return cell('', 'dim');
    }
    const role: ColorRole = call.state === 'failed' ? 'bad' : 'ok';
    return cell(statusGlyph(call.state, input.glyphs), role);
}

function agentTarget(agent: TreeAgent, input: ToolTreeInput): Cell[] {
    const face = faceFor(agent.model, agent.contextPercent, input.glyphs);
    const split = agent.name.lastIndexOf(':') + 1;
    const cells = [
        cell(face.icon, face.hue),
        cell(` ${AGENT_BAR}`, agentTypeRole(agent.type)),
        cell(agent.name.slice(0, split), 'dim'),
        cell(agent.name.slice(split), 'text'),
    ];
    if (agent.description !== '') {
        cells.push(cell(`${SEPARATOR}${agent.description}`, 'text'));
    }
    return cells;
}

function targetCells(call: TreeCall, input: ToolTreeInput): Cell[] {
    if (call.tool === AGENT_TOOL && call.agent !== null) {
        return agentTarget(call.agent, input);
    }
    if (call.tool === BASH_TOOL) {
        return bashCells(call.target);
    }
    return [cell(call.target, 'text')];
}

function callLine(call: TreeCall, rail: string, input: ToolTreeInput): Line {
    const glyph = toolGlyph(call.tool, input.glyphs);
    return {
        kind: 'call',
        rail,
        icon: iconCell(call, input),
        name: cell(call.tool, glyph.role),
        target: targetCells(call, input),
        result: resultText(call),
        mark: markCell(call, input),
    };
}

function firstLine(text: string): string {
    return (text.split('\n')[0] ?? '').trim();
}

function flatten(
    calls: readonly TreeCall[],
    trunk: string,
    input: ToolTreeInput,
): Line[] {
    const out: Line[] = [];
    calls.forEach((call, index) => {
        const isLast = index === calls.length - 1;
        const below = trunk + (isLast ? BLANK : PIPE);
        const kids = call.agent?.calls ?? [];
        out.push(callLine(call, trunk + (isLast ? CORNER : TEE), input));
        if (call.error !== null) {
            const hook = kids.length > 0 ? TEE : CORNER;
            out.push({
                kind: 'error',
                rail: below + hook,
                text: firstLine(call.error),
            });
        }
        out.push(...flatten(kids, below, input));
    });
    return out;
}

function leftWidth(line: CallLine): number {
    return (
        displayWidth(line.rail) + GLYPH_WIDTH + 1 + displayWidth(line.name.text)
    );
}

function measure(lines: readonly Line[], inner: number): Layout {
    let left = 0;
    let result = 0;
    let mark = 1;
    for (const line of lines) {
        if (line.kind === 'call') {
            left = Math.max(left, leftWidth(line));
            result = Math.max(result, displayWidth(line.result));
            mark = Math.max(mark, displayWidth(line.mark.text));
        }
    }
    const withResult = inner - left - GAP - GAP - result - 1 - mark;
    if (result === 0 || withResult >= MIN_TARGET) {
        return { left, target: withResult, result, mark };
    }
    return { left, target: inner - left - GAP - 1 - mark, result: 0, mark };
}

function callRow(line: CallLine, layout: Layout): Cell[] {
    const icon = { ...line.icon, text: padEnd(line.icon.text, GLYPH_WIDTH) };
    const head = [cell(line.rail, 'dim'), icon, cell(' ', 'text'), line.name];
    const spacing = layout.left - cellsWidth(head);
    const cells = [
        ...head,
        cell(' '.repeat(Math.max(0, spacing) + GAP), 'text'),
        ...fillCells(line.target, layout.target),
    ];
    if (layout.result > 0) {
        cells.push(
            cell(' '.repeat(GAP), 'text'),
            cell(padEnd(line.result, layout.result), 'dim'),
        );
    }
    cells.push(cell(' ', 'text'), {
        ...line.mark,
        text: padEnd(line.mark.text, layout.mark),
    });
    return cells;
}

function errorRow(line: ErrorLine): Cell[] {
    return [cell(line.rail, 'dim'), cell(line.text, 'bad')];
}

function boxed(cells: readonly Cell[], inner: number): Cell[] {
    return [
        cell(`${MARKS.bar} `, 'border'),
        ...fillCells(cells, inner),
        cell(` ${MARKS.bar}`, 'border'),
    ];
}

/**
 * Builds the boxed tree: the titled top border, one row per call (plus error
 * rows), and the plain bottom. When narrow the result column goes first and
 * then targets are cut with an ellipsis. An empty run draws nothing.
 */
export function toolTreeRows(input: ToolTreeInput, width: number): Cell[][] {
    if (input.calls.length === 0) {
        return [];
    }
    const inner = Math.max(0, width - SIDE_WIDTH);
    const lines = flatten(input.calls, '', input);
    const layout = measure(lines, inner);
    const body = lines.map((line) => {
        const cells =
            line.kind === 'call' ? callRow(line, layout) : errorRow(line);
        return boxed(cells, inner);
    });
    const top = titledTop(titleCells(input.calls), tailCells(input), width);
    return [top, ...body, plainBottom(width)];
}
