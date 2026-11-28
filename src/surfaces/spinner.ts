/**
 * Spinner surface: draws the whole spinner as one hudmaxx row, the mark and
 * the activity word, the turn's elapsed time and output tokens, then each
 * running subagent with its current tool call. The engine's own glyph, verb
 * and figures are not drawn. The render hook only reads state; layout lives
 * in pure functions.
 */
import type { On } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { AgentFacts } from '../adapter/state';
import { MARKS, toolGlyph } from '../palette/glyphs';
import type { GlyphSet } from '../palette/glyphs';
import { resolveTheme } from '../palette/themes';
import type { ColorRole } from '../palette/themes';
import { formatDuration, formatTokens } from '../render/format';
import { fitSegments } from '../render/layout';
import type { Cell } from '../render/layout';
import { displayWidth, truncate } from '../render/width';
import type { HudConfig } from '../signals/config';
import { agentTypeRole } from './agent_row';

const MARK = '✦';
const LEAD = ' ';
const FIGURE_GAP = '  ·  ';
const GROUP_GAP = '    ';
const AGENT_GAP = '  ';
const FALLBACK_COLUMNS = 80;
const NAME_COLUMNS = 20;
const TARGET_COLUMNS = 24;
const UNKNOWN_WORD = 'working';

const WORDS: ReadonlyMap<string, string> = new Map([
    ['requesting', 'sending'],
    ['thinking', 'thinking'],
    ['responding', 'writing'],
    ['tool-input', 'preparing a tool'],
    ['tool-use', 'running a tool'],
]);

export interface SpinnerSpan {
    text: string;
    role: ColorRole;
}

export interface SpinnerView {
    mode: string;
    agents: readonly AgentFacts[];
    glyphs: GlyphSet;
    columns: number;
    elapsedMs: number | null;
    outputTokens: number;
}

export function spinnerWord(mode: string): string {
    return WORDS.get(mode) ?? UNKNOWN_WORD;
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

function headSpans(view: SpinnerView): SpinnerSpan[] {
    const spans: SpinnerSpan[] = [
        { text: LEAD + MARK, role: 'accent' },
        { text: ` ${spinnerWord(view.mode)}`, role: 'text' },
    ];
    if (view.elapsedMs !== null) {
        spans.push({
            text: FIGURE_GAP + formatDuration(view.elapsedMs),
            role: 'dim',
        });
    }
    if (view.outputTokens > 0) {
        const figure = `${MARKS.behind} ${formatTokens(view.outputTokens)}`;
        spans.push({ text: FIGURE_GAP + figure, role: 'dim' });
    }
    return spans;
}

function spansWidth(spans: readonly SpinnerSpan[]): number {
    return displayWidth(spans.map((span) => span.text).join(''));
}

/**
 * The whole spinner row as colored spans. Running agents come newest first
 * and are dropped from the right until the whole row, head included, fits.
 */
export function spinnerSpans(view: SpinnerView): SpinnerSpan[] {
    const head = headSpans(view);
    const running = view.agents
        .filter((agent) => agent.endedAt === null)
        .sort((a, b) => b.startedAt - a.startedAt);
    const cells = running.map((agent, index) =>
        agentCell(agent, view.glyphs, running.length - index),
    );
    const budget = view.columns - spansWidth(head) - displayWidth(GROUP_GAP);
    const kept = fitSegments(cells, budget, AGENT_GAP);
    const spans = [...head];
    kept.forEach((cell, index) => {
        const gap = index === 0 ? GROUP_GAP : AGENT_GAP;
        spans.push({ text: gap + cell.text, role: cell.role });
    });
    return spans;
}

export function registerSpinner(on: On, config: HudConfig): void {
    on('ui.render', { component: 'Spinner' }, async ($, e) => {
        const { state, ui, clock } = createDeps($);
        const turn = await state.turn.get();
        const tick = await state.tick.get();
        const step = await state.step.get();
        const agents = await state.agents.get();
        const wallNow = await clock.now();
        const now = tick.at > 0 ? tick.at : wallNow;
        const since = turn.startedAt;
        const outputTokens = step.requests
            .filter((r) => r.agentId === null && r.at >= (since ?? 0))
            .reduce((sum, r) => sum + r.output, 0);
        const spans = spinnerSpans({
            mode: e.props.mode,
            agents,
            glyphs: config.glyphs,
            columns: e.viewport?.columns ?? FALLBACK_COLUMNS,
            elapsedMs: since === null ? null : Math.max(0, now - since),
            outputTokens,
        });
        const theme = resolveTheme(config.theme);
        return ui.oneLine(
            e,
            spans.map((span) => ({
                text: span.text,
                color: theme.colors[span.role],
            })),
        );
    });
}
