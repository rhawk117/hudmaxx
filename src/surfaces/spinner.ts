/**
 * Spinner surface: replaces the engine's verb with a word for what Claude is
 * doing, keeps the engine's timer and token figures, and names each running
 * subagent after them with its current tool call. The render hook only reads
 * state; layout lives in pure functions.
 */
import type { On } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { AgentFacts } from '../adapter/state';
import { toolGlyph } from '../palette/glyphs';
import type { GlyphSet } from '../palette/glyphs';
import { resolveTheme } from '../palette/themes';
import { fitSegments } from '../render/layout';
import type { Cell } from '../render/layout';
import { displayWidth, truncate } from '../render/width';
import type { HudConfig } from '../signals/config';
import { agentTypeRole } from './agent_row';

export type SpinnerMode =
    'requesting' | 'responding' | 'thinking' | 'tool-input' | 'tool-use';

const MARK = '✦';
const SEPARATOR = '  ';
const LEAD = '  ';
const FALLBACK_COLUMNS = 80;
const ENGINE_RESERVE = 40;
const NAME_COLUMNS = 20;
const TARGET_COLUMNS = 24;

const WORDS: Readonly<Record<SpinnerMode, string>> = {
    requesting: 'sending',
    thinking: 'thinking',
    responding: 'writing',
    'tool-input': 'preparing a tool',
    'tool-use': 'running a tool',
};

export interface SpinnerView {
    mode: SpinnerMode;
    agents: readonly AgentFacts[];
    glyphs: GlyphSet;
    columns: number;
}

export function activityWord(mode: SpinnerMode): string {
    return `${MARK} ${WORDS[mode]}`;
}

function agentCell(
    agent: AgentFacts,
    glyphs: GlyphSet,
    priority: number,
): Cell {
    const name = truncate(agent.name, NAME_COLUMNS);
    let doing = 'working';
    if (agent.currentTool !== null) {
        const look = toolGlyph(agent.currentTool, glyphs);
        const target = truncate(
            agent.currentTarget ?? agent.currentTool,
            TARGET_COLUMNS,
        );
        doing = `${look.glyph} ${target}`;
    }
    return {
        text: `${name} ${doing}`,
        priority,
        role: agentTypeRole(agent.type),
    };
}

/**
 * Running agents, newest first. Earlier agents get the higher priority, so
 * fitSegments drops from the right when the width cannot hold them all.
 */
export function spinnerAgentCells(view: SpinnerView): Cell[] {
    const running = view.agents
        .filter((agent) => agent.endedAt === null)
        .sort((a, b) => b.startedAt - a.startedAt);
    const cells = running.map((agent, index) =>
        agentCell(agent, view.glyphs, running.length - index),
    );
    const used = displayWidth(activityWord(view.mode)) + ENGINE_RESERVE;
    const budget = view.columns - used - displayWidth(LEAD);
    return fitSegments(cells, budget, SEPARATOR);
}

export function registerSpinner(on: On, config: HudConfig): void {
    on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
        const { state, ui } = createDeps($);
        const agents = await state.agents.get();
        const mode: SpinnerMode = e.props.mode;
        const columns = e.viewport?.columns ?? FALLBACK_COLUMNS;
        const cells = spinnerAgentCells({
            mode,
            agents,
            columns,
            glyphs: config.glyphs,
        });
        const engine = await next({
            ...e,
            props: { ...e.props, word: activityWord(mode), message: null },
        });
        if (cells.length === 0) {
            return engine;
        }
        const theme = resolveTheme(config.theme);
        const elements = ui.elements(e);
        const spans = cells.map((cell, index) => ({
            text: (index > 0 ? SEPARATOR : LEAD) + cell.text,
            color: theme.colors[cell.role],
        }));
        return elements.Box({
            flexDirection: 'row',
            children: [engine, ui.oneLine(e, spans)],
        });
    });
}
