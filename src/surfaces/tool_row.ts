/**
 * Tool row cells: the pure builders behind the tool use surface. The detailed
 * row is glyph, name, target and mark; the compact row adds the twinkle while
 * a call runs, the skill burst and sweep, and an Agent call's identity cells.
 */
import { agentIdentity } from '../palette/faces';
import {
    AGENT_BAR,
    MARKS,
    statusGlyph,
    statusRole,
    toolGlyph,
} from '../palette/glyphs';
import type { GlyphSet } from '../palette/glyphs';
import { BURST_FRAMES } from '../palette/sparkle';
import { burst, shimmer, twinkle } from '../render/animate';
import { bashCells } from '../render/bash_cells';
import { fitSegments } from '../render/layout';
import type { Cell } from '../render/layout';
import { displayWidth, truncate } from '../render/width';
import { TOOL } from '../signals/tool_names';
import { toolTarget } from '../signals/tool_target';

const TARGET_COLUMNS = 80;
const FALLBACK_COLUMNS = 80;
const MIN_TARGET_COLUMNS = 8;
const PRIORITY = {
    glyph: 4,
    name: 4,
    target: 2,
    mark: 3,
    agentCore: 9,
    prefix: 5,
} as const;
const DEFAULT_AGENT_TYPE = 'general-purpose';
const LIT_WIDTH = 3;

export interface ToolUseProps {
    tool: string;
    input: unknown;
    isRunning: boolean;
    isErrored: boolean;
    isInterrupted: boolean;
}

type MarkStatus = 'failed' | 'running' | 'ok' | 'interrupted';

function statusOf(props: ToolUseProps): MarkStatus {
    if (props.isInterrupted) {
        return 'interrupted';
    }
    if (props.isErrored) {
        return 'failed';
    }
    return props.isRunning ? 'running' : 'ok';
}

function markCell(props: ToolUseProps, glyphs: GlyphSet): RowCell {
    const status = statusOf(props);
    if (status === 'interrupted') {
        return {
            text: MARKS.interrupted,
            priority: PRIORITY.mark,
            role: 'warn',
        };
    }
    return {
        text: statusGlyph(status, glyphs),
        priority: PRIORITY.mark,
        role: statusRole(status),
    };
}

/**
 * The cells of the expanded row, cut to the window like the compact row: the
 * target is shortened first, then whole cells go lowest priority first.
 */
export function toolUseCells(
    props: ToolUseProps,
    glyphs: GlyphSet,
    columns: number = FALLBACK_COLUMNS,
): RowCell[] {
    const look = toolGlyph(props.tool, glyphs);
    const cells: RowCell[] = [
        { text: look.glyph, priority: PRIORITY.glyph, role: look.role },
        { text: props.tool, priority: PRIORITY.name, role: look.role },
    ];
    const target = toolTarget(props.tool, props.input, TARGET_COLUMNS);
    if (target !== '') {
        cells.push(targetCell(props.tool, target));
    }
    cells.push(markCell(props, glyphs));
    return colourBash(fitSegments(fitFlexible(cells, columns), columns, ' '));
}

export interface AgentLook {
    model: string;
    type: string;
}

export interface StandaloneView {
    props: ToolUseProps;
    glyphs: GlyphSet;
    frame: number;
    /** Frames since a Skill call started; null when unknown or not a Skill. */
    loadFrame: number | null;
    agent: AgentLook | null;
}

export interface RowCell extends Cell {
    /** Drawn right after the cell before it, with no gap. */
    glued?: boolean;
    /** The one cell that is cut to fit the rest of the row. */
    flexible?: boolean;
    /** A Bash command: split into lexer-coloured cells once it is cut. */
    bash?: boolean;
}

function targetCell(tool: string, target: string): RowCell {
    const cell: RowCell = {
        text: target,
        priority: PRIORITY.target,
        role: 'text',
        flexible: true,
    };
    if (tool === TOOL.bash) {
        cell.bash = true;
    }
    return cell;
}

/** Replaces each Bash cell, already cut to fit, with its coloured pieces. */
function colourBash(cells: readonly RowCell[]): RowCell[] {
    return cells.flatMap((entry) => {
        if (entry.bash !== true) {
            return [entry];
        }
        return bashCells(entry.text).map((piece, index) => ({
            ...piece,
            glued: index > 0 || entry.glued === true,
        }));
    });
}

type Fields = Readonly<Record<string, unknown>>;

function inputText(input: unknown, key: string): string {
    if (typeof input !== 'object' || input === null) {
        return '';
    }
    const value = (input as Fields)[key];
    return typeof value === 'string' ? value : '';
}

export function agentTypeOf(input: unknown, known: string | null): string {
    const given = inputText(input, 'subagent_type');
    if (given !== '') {
        return given;
    }
    return known ?? DEFAULT_AGENT_TYPE;
}

function statusCell(view: StandaloneView): RowCell | null {
    if (view.props.isRunning && !view.props.isErrored) {
        return null;
    }
    return markCell(view.props, view.glyphs);
}

function agentCells(view: StandaloneView, agent: AgentLook): RowCell[] {
    const { input } = view.props;
    // NOTE:: the state holds no context fill per subagent, so the face shows
    // the model with a neutral mood until one is tracked.
    const id = agentIdentity(
        { ...agent, name: inputText(input, 'name'), contextPercent: null },
        view.glyphs,
    );
    const { prefix, base } = id;
    const cells: RowCell[] = [
        { text: id.face.icon, priority: PRIORITY.agentCore, role: id.face.hue },
        { text: AGENT_BAR, priority: PRIORITY.agentCore, role: id.barRole },
    ];
    if (prefix !== '') {
        cells.push({ text: prefix, priority: PRIORITY.prefix, role: 'dim' });
    }
    cells.push({
        text: base,
        priority: PRIORITY.agentCore,
        role: 'text',
        glued: prefix !== '',
    });
    const description = inputText(input, 'description');
    if (description !== '') {
        cells.push({
            text: description,
            priority: PRIORITY.target,
            role: 'text',
            flexible: true,
        });
    }
    return cells;
}

function groupRuns(pieces: readonly Cell[]): RowCell[] {
    const runs: RowCell[] = [];
    for (const piece of pieces) {
        const last = runs.at(-1);
        if (last?.role === piece.role) {
            last.text += piece.text;
        } else {
            runs.push({
                text: piece.text,
                priority: PRIORITY.target,
                role: piece.role,
                glued: runs.length > 0,
            });
        }
    }
    return runs;
}

/**
 * The skill name in fuchsia. After the burst frames a three-cell highlight
 * sweeps it once, from the first letter to the last; before and after, the
 * name is one still cell.
 */
function skillCells(name: string, loadFrame: number | null): RowCell[] {
    if (name === '') {
        return [];
    }
    const text = truncate(name, TARGET_COLUMNS);
    const step = loadFrame === null ? -1 : loadFrame - BURST_FRAMES.length;
    const pieces = shimmer(text, Math.max(step, 0), 'fuchsia');
    if (step < 0 || step > pieces.length - LIT_WIDTH) {
        return [
            {
                text,
                priority: PRIORITY.target,
                role: 'fuchsia',
                flexible: true,
            },
        ];
    }
    return groupRuns(pieces);
}

function isBursting(view: StandaloneView): boolean {
    const { loadFrame } = view;
    return (
        view.props.tool === TOOL.skill &&
        loadFrame !== null &&
        loadFrame < BURST_FRAMES.length
    );
}

function iconText(view: StandaloneView, glyph: string): string {
    if (isBursting(view)) {
        return burst(view.loadFrame ?? 0, glyph);
    }
    return isRunningRow(view) ? twinkle(view.frame) : glyph;
}

function isRunningRow(view: StandaloneView): boolean {
    return view.props.isRunning && !view.props.isErrored;
}

function plainCells(view: StandaloneView): RowCell[] {
    const { props } = view;
    const look = toolGlyph(props.tool, view.glyphs);
    const warm = isRunningRow(view) && !isBursting(view);
    const cells: RowCell[] = [
        {
            text: iconText(view, look.glyph),
            priority: PRIORITY.glyph,
            role: warm ? 'warn' : look.role,
            bold: props.tool === TOOL.bash,
        },
        { text: props.tool, priority: PRIORITY.name, role: look.role },
    ];
    if (props.tool === TOOL.skill) {
        const name = inputText(props.input, 'skill');
        cells.push(...skillCells(name, view.loadFrame));
        return cells;
    }
    const target = toolTarget(props.tool, props.input, TARGET_COLUMNS);
    if (target !== '') {
        cells.push(targetCell(props.tool, target));
    }
    return cells;
}

function gappedWidth(cells: readonly RowCell[]): number {
    let total = 0;
    for (const [index, cell] of cells.entries()) {
        const gap = index === 0 || cell.glued === true ? 0 : 1;
        total += gap + displayWidth(cell.text);
    }
    return total;
}

function fitFlexible(cells: readonly RowCell[], columns: number): RowCell[] {
    const index = cells.findIndex((cell) => cell.flexible === true);
    const flex = cells[index];
    if (flex === undefined) {
        return [...cells];
    }
    const rest = cells.filter((cell) => cell !== flex);
    const room = columns - gappedWidth(rest) - 1;
    if (room < MIN_TARGET_COLUMNS) {
        return rest;
    }
    return cells.map((cell) =>
        cell === flex ? { ...cell, text: truncate(cell.text, room) } : cell,
    );
}

/**
 * The cells of a standalone row, in order, cut to the width: the target (or
 * the Agent description) is shortened first, then whole cells go lowest
 * priority first.
 */
export function standaloneCells(
    view: StandaloneView,
    columns: number,
): RowCell[] {
    const lead =
        view.agent === null ? plainCells(view) : agentCells(view, view.agent);
    const mark = statusCell(view);
    const all = mark === null ? lead : [...lead, mark];
    return colourBash(fitSegments(fitFlexible(all, columns), columns, ' '));
}
