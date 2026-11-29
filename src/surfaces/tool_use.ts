/**
 * Tool use surface: in the detailed transcript, puts a row above the engine's
 * own drawing of each tool call, with the tool's glyph in the tool's colour,
 * the tool name, its target and a mark for failed, interrupted, running or
 * done. The compact row is drawn here too: the tool icon (a twinkle while the
 * call runs), name, target and a mark; an Agent call shows the subagent's
 * face, a bar in its type's colour, its name and the description. The result
 * block under the row is the engine's own component and is not touched. The
 * row of the call a permission prompt waits for gets the explainer box below.
 */
import type {
    ElementTable,
    On,
    RenderElement,
    ResolveInput,
} from 'claude-code';

import type { Clock } from '../adapter/clock';
import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';
import type { HudState as State } from '../adapter/state';
import type { GlyphSet } from '../palette/glyphs';
import { resolveTheme } from '../palette/themes';
import type { Theme } from '../palette/themes';
import type { Cell } from '../render/layout';
import { paintCells } from '../render/paint';
import { FRAME_MS } from '../signals/animate';
import type { HudConfig } from '../signals/config';
import { TOOL } from '../signals/tool_names';
import { pendingBox } from './tool_pending';
import { agentTypeOf, standaloneCells, toolUseCells } from './tool_row';
import type { RowCell, StandaloneView, ToolUseProps } from './tool_row';

const CELL_GAP = ' ';
const FALLBACK_COLUMNS = 80;

export interface ViewArgs {
    state: State;
    clock: Clock;
    props: ToolUseProps;
    spawnId: string;
    glyphs: GlyphSet;
}

/**
 * Frames since the call began, from the recorded start and the clock; the
 * frame atom is read so the row redraws while the animation plays.
 */
export async function loadFrameOf(args: ViewArgs): Promise<number | null> {
    const { state, clock, props, spawnId } = args;
    if (props.tool !== TOOL.skill) {
        return null;
    }
    await state.frame.get();
    const { feed } = await state.tools.get();
    const call = feed.find((entry) => entry.id === spawnId);
    if (call === undefined) {
        return null;
    }
    const elapsed = (await clock.now()) - call.at;
    return Math.max(0, Math.floor(elapsed / FRAME_MS));
}

async function standaloneView(args: ViewArgs): Promise<StandaloneView> {
    const { state, props, spawnId, glyphs } = args;
    const frame = props.isRunning ? (await state.frame.get()).n : 0;
    const loadFrame = await loadFrameOf(args);
    if (props.tool !== TOOL.agent) {
        return { props, glyphs, frame, loadFrame, agent: null };
    }
    const agents = await state.agents.get();
    const facts = agents.find((agent) => agent.spawnId === spawnId);
    const agent = {
        model: facts?.model ?? '',
        type: agentTypeOf(props.input, facts?.type ?? null),
    };
    return { props, glyphs, frame, loadFrame, agent };
}

function standaloneRow(
    table: ElementTable,
    cells: readonly Cell[],
    theme: Theme,
): RenderElement {
    const children = paintCells(cells, theme).map((span, index) => {
        const glued = (cells[index] as RowCell).glued === true;
        const lead = index === 0 || glued ? '' : CELL_GAP;
        const { text, ...style } = span;
        return table.Text({
            children: [`${lead}${text}`],
            ...style,
            wrap: 'truncate-end',
        });
    });
    return table.Box({ flexDirection: 'row', children });
}

interface DrawArgs {
    deps: Deps;
    e: ResolveInput;
    props: ToolUseProps;
    spawnId: string;
    theme: Theme;
    columns: number;
    glyphs: GlyphSet;
}

async function collapsedRow(args: DrawArgs): Promise<RenderElement> {
    const { deps, e, props, spawnId, theme, columns, glyphs } = args;
    const { ui, state, clock } = deps;
    const calls = [props];
    const box = await pendingBox({
        ui,
        state,
        clock,
        e,
        theme,
        columns,
        calls,
        glyphs,
    });
    const view = await standaloneView({ state, clock, props, spawnId, glyphs });
    const table = ui.elements(e);
    const row = standaloneRow(table, standaloneCells(view, columns), theme);
    if (box === null) {
        return row;
    }
    return table.Box({ flexDirection: 'column', children: [row, box] });
}

function expandedRow(args: DrawArgs, engine: RenderElement): RenderElement {
    const { deps, e, props, theme, columns, glyphs } = args;
    const cells = toolUseCells(props, glyphs, columns);
    const table = deps.ui.elements(e);
    return table.Box({
        flexDirection: 'column',
        children: [standaloneRow(table, cells, theme), engine],
    });
}

export function registerToolUse(on: On, config: HudConfig): void {
    on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
        const args: DrawArgs = {
            deps: createDeps($),
            e,
            props: e.props,
            spawnId: e.props.tool_use_id,
            theme: resolveTheme(config.theme),
            columns: e.viewport?.columns ?? FALLBACK_COLUMNS,
            glyphs: config.glyphs,
        };
        if (e.props.isExpanded !== true) {
            return collapsedRow(args);
        }
        return expandedRow(args, await next(e));
    });
}
