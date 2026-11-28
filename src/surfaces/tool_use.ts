/**
 * Tool use surface: in the detailed transcript, puts a row above the engine's
 * own drawing of each tool call, with the tool's glyph in the tool's colour,
 * the tool name, its target and a mark for failed, interrupted, running or
 * done. The compact row is passed through unchanged, except that the row of
 * the call a permission prompt waits for gets the explainer box below it.
 */
import type {
    EngineInterface,
    On,
    RenderElement,
    ResolveInput,
} from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { createState } from '../adapter/state';
import type { HudState as State } from '../adapter/state';
import { createUi } from '../adapter/ui';
import type { Ui } from '../adapter/ui';
import { MARKS, statusGlyph, toolGlyph } from '../palette/glyphs';
import type { GlyphSet } from '../palette/glyphs';
import { resolveTheme } from '../palette/themes';
import type { Theme } from '../palette/themes';
import type { Cell } from '../render/layout';
import type { HudConfig } from '../signals/config';
import { toolTarget } from '../signals/tool_target';
import { holdsPending, permissionBox } from './permission_box';
import type { PendingCall } from './permission_box';

const CELL_GAP = ' ';
const TARGET_COLUMNS = 80;
const FALLBACK_COLUMNS = 80;
const PRIORITY = { glyph: 4, name: 4, target: 2, mark: 3 } as const;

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

function markCell(props: ToolUseProps, glyphs: GlyphSet): Cell {
    const status = statusOf(props);
    if (status === 'interrupted') {
        return {
            text: MARKS.interrupted,
            priority: PRIORITY.mark,
            role: 'warn',
        };
    }
    const roles = { failed: 'bad', running: 'warn', ok: 'ok' } as const;
    return {
        text: statusGlyph(status, glyphs),
        priority: PRIORITY.mark,
        role: roles[status],
    };
}

export function toolUseCells(props: ToolUseProps, glyphs: GlyphSet): Cell[] {
    const look = toolGlyph(props.tool, glyphs);
    const cells: Cell[] = [
        { text: look.glyph, priority: PRIORITY.glyph, role: look.role },
        { text: props.tool, priority: PRIORITY.name, role: look.role },
    ];
    const target = toolTarget(props.tool, props.input, TARGET_COLUMNS);
    if (target !== '') {
        cells.push({ text: target, priority: PRIORITY.target, role: 'text' });
    }
    cells.push(markCell(props, glyphs));
    return cells;
}

export interface PendingBoxArgs {
    ui: Ui;
    state: State;
    clock: Clock;
    e: ResolveInput;
    theme: Theme;
    columns: number;
    calls: readonly PendingCall[];
    glyphs: GlyphSet;
}

/**
 * The explainer box for the open permission prompt when one of the calls is
 * the one it waits for, otherwise null. Reads state and the clock only.
 */
export async function pendingBox(
    args: PendingBoxArgs,
): Promise<RenderElement | null> {
    const { ui, state, clock, e, theme, columns, calls, glyphs } = args;
    const { pending } = await state.permission.get();
    if (pending?.open !== true || !holdsPending(pending, calls)) {
        return null;
    }
    const now = await clock.now();
    return permissionBox({
        ui,
        e,
        view: { ...pending, now, glyphs },
        theme,
        columns,
    });
}

function createDeps($: EngineInterface): {
    ui: Ui;
    state: State;
    clock: Clock;
} {
    return { ui: createUi($), state: createState($), clock: createClock($) };
}

export function registerToolUse(on: On, config: HudConfig): void {
    on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
        if (e.props.isExpanded !== true) {
            const { ui, state, clock } = createDeps($);
            const theme = resolveTheme(config.theme);
            const calls = [e.props];
            const columns = e.viewport?.columns ?? FALLBACK_COLUMNS;
            const box = await pendingBox({
                ui,
                state,
                clock,
                e,
                theme,
                columns,
                calls,
                glyphs: config.glyphs,
            });
            if (box === null) {
                return next(e);
            }
            const engine = await next(e);
            return ui.elements(e).Box({
                flexDirection: 'column',
                children: [engine, box],
            });
        }
        const ui = createUi($);
        const theme = resolveTheme(config.theme);
        const spans = toolUseCells(e.props, config.glyphs).flatMap(
            (cell, index) => {
                const text =
                    index === 0 ? cell.text : `${CELL_GAP}${cell.text}`;
                return [{ text, color: theme.colors[cell.role] }];
            },
        );
        const table = ui.elements(e);
        const engine = await next(e);
        return table.Box({
            flexDirection: 'column',
            children: [ui.oneLine(e, spans), engine],
        });
    });
}
