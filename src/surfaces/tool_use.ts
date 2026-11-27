/**
 * Tool use surface: in the detailed transcript, puts a row above the engine's
 * own drawing of each tool call, with the tool's glyph in the tool's colour,
 * the tool name, its target and a mark for failed, interrupted, running or
 * done. The compact row is passed through unchanged.
 */
import type { On } from 'claude-code';

import { createUi } from '../adapter/ui';
import { statusGlyph, toolGlyph } from '../palette/glyphs';
import type { GlyphSet, Status } from '../palette/glyphs';
import { resolveTheme } from '../palette/themes';
import type { Cell } from '../render/layout';
import type { HudConfig } from '../signals/config';
import { toolTarget } from '../signals/tool_target';

const CELL_GAP = ' ';
const TARGET_COLUMNS = 80;
const INTERRUPTED_MARK = '⊘';
const PRIORITY = { glyph: 4, name: 4, target: 2, mark: 3 } as const;

export interface ToolUseProps {
    tool: string;
    input: unknown;
    isRunning: boolean;
    isErrored: boolean;
    isInterrupted: boolean;
}

function statusOf(props: ToolUseProps): Status | 'interrupted' {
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
            text: INTERRUPTED_MARK,
            priority: PRIORITY.mark,
            role: 'warn',
        };
    }
    const roles = { failed: 'bad', running: 'warn', ok: 'ok' } as const;
    const role =
        status === 'idle' || status === 'waiting' ? 'dim' : roles[status];
    return { text: statusGlyph(status, glyphs), priority: PRIORITY.mark, role };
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

export function registerToolUse(on: On, config: HudConfig): void {
    on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
        if (e.props.isExpanded !== true) {
            return next(e);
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
