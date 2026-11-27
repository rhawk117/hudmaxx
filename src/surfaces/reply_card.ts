/**
 * Reply card surface: wraps each assistant reply block in a rounded box with
 * a one-row header (agent, model, turn, effort, thinking, elapsed). The body
 * is the engine's own drawing, awaited once, so code blocks inside a reply
 * are still handed to the code block surface. The render hook only reads
 * state and builds the tree.
 */
import type {
    EngineInterface,
    On,
    RenderElement,
    ResolveInput,
} from 'claude-code';

import { createState } from '../adapter/state';
import type {
    AgentFacts,
    HudState as State,
    ReplyStats,
} from '../adapter/state';
import { createUi } from '../adapter/ui';
import type { Ui } from '../adapter/ui';
import { resolveTheme } from '../palette/themes';
import type { Theme } from '../palette/themes';
import { splitCallouts } from '../render/callouts';
import type { ReplyPart } from '../render/callouts';
import { formatDuration } from '../render/format';
import { fitSegments } from '../render/layout';
import type { Cell } from '../render/layout';
import type { HudConfig } from '../signals/config';

import { replyFooterCells } from './reply_footer';

const SEPARATOR = '  ';
const MAIN_AGENT = 'main';
const CONTINUED = 'continued';
const FALLBACK_COLUMNS = 80;
const CARD_CHROME = 4;
const LABELS = { note: 'Note', warning: 'Warning' } as const;

const PRIORITY = {
    agent: 6,
    model: 5,
    turn: 4,
    effort: 3,
    thinking: 2,
    elapsed: 1,
} as const;

export interface ReplyView {
    stats: ReplyStats | null;
    agentName: string;
    turn: number;
}

interface ReplyDeps {
    state: State;
    ui: Ui;
}

interface ReplyProps {
    isFirstOfReply: boolean;
    isSummary?: true;
}

function createDeps($: EngineInterface): ReplyDeps {
    return { state: createState($), ui: createUi($) };
}

/**
 * The engine hands no step index with a reply block, and the props of an
 * AssistantMessage name no agent, so the main-loop reply stats of the given
 * turn that were recorded last stand for the block.
 */
export function findReplyStats(
    replies: readonly ReplyStats[],
    props: unknown,
    turn: number,
): ReplyStats | null {
    if (typeof props !== 'object' || props === null) {
        return null;
    }
    const found = replies.findLast(
        (reply) => reply.turn === turn && reply.agentId === null,
    );
    return found ?? null;
}

function agentNameOf(
    stats: ReplyStats | null,
    agents: readonly AgentFacts[],
): string {
    const id = stats?.agentId ?? null;
    if (id === null) {
        return MAIN_AGENT;
    }
    return agents.find((entry) => entry.id === id)?.name ?? id;
}

function statsCells(stats: ReplyStats): Cell[] {
    const cells: Cell[] = [];
    if (stats.model !== null) {
        cells.push({
            text: stats.model,
            priority: PRIORITY.model,
            role: 'text',
        });
    }
    return cells;
}

function detailCells(stats: ReplyStats): Cell[] {
    const cells: Cell[] = [];
    if (stats.effort !== null) {
        cells.push({
            text: stats.effort,
            priority: PRIORITY.effort,
            role: 'dim',
        });
    }
    cells.push({
        text: stats.isThinking ? 'thinking on' : 'thinking off',
        priority: PRIORITY.thinking,
        role: stats.isThinking ? 'accent' : 'dim',
    });
    cells.push({
        text: formatDuration(stats.apiMs),
        priority: PRIORITY.elapsed,
        role: 'dim',
    });
    return cells;
}

export function replyHeaderCells(view: ReplyView, columns: number): Cell[] {
    const agent: Cell = {
        text: view.agentName,
        priority: PRIORITY.agent,
        role: 'accent',
    };
    const turn: Cell = {
        text: `turn ${String(view.turn)}`,
        priority: PRIORITY.turn,
        role: 'text',
    };
    if (view.stats === null) {
        return fitSegments([agent, turn], columns, SEPARATOR);
    }
    const cells = [
        agent,
        ...statsCells(view.stats),
        turn,
        ...detailCells(view.stats),
    ];
    return fitSegments(cells, columns, SEPARATOR);
}

interface CalloutCtx {
    ui: Ui;
    theme: Theme;
    text: string;
}

function calloutBox(
    ctx: CalloutCtx,
    e: ResolveInput,
    part: ReplyPart,
): RenderElement {
    const { ui, theme } = ctx;
    const kind = part.kind === 'warning' ? 'warning' : 'note';
    const color = theme.colors[kind];
    const rows = part.text
        .split('\n')
        .map((row) => ui.line(e, [{ text: row, color: theme.colors.text }]));
    return ui.elements(e).Box({
        flexDirection: 'column',
        borderStyle: 'round',
        borderColor: color,
        paddingX: 1,
        children: [ui.line(e, [{ text: LABELS[kind], color }]), ...rows],
    });
}

async function drawBody(
    ctx: CalloutCtx,
    e: ResolveInput,
    drawProse: (text: string | null) => Promise<RenderElement>,
): Promise<RenderElement[]> {
    const parts = splitCallouts(ctx.text);
    if (parts.length === 1 && parts[0]?.kind === 'prose') {
        return [await drawProse(null)];
    }
    const body: RenderElement[] = [];
    for (const part of parts) {
        if (part.kind === 'prose') {
            body.push(await drawProse(part.text));
        } else {
            body.push(calloutBox(ctx, e, part));
        }
    }
    return body;
}

async function readView(state: State, props: ReplyProps): Promise<ReplyView> {
    const turn = (await state.turn.get()).number;
    const replies = await state.replies.get();
    const stats = findReplyStats(replies, props, turn);
    const agents = await state.agents.get();
    return { stats, agentName: agentNameOf(stats, agents), turn };
}

export function registerReplyCard(on: On, config: HudConfig): void {
    on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
        if (e.props.isSummary === true) {
            return next(e);
        }
        const { state, ui } = createDeps($);
        const theme = resolveTheme(config.theme);
        const elements = ui.elements(e);
        const body = await drawBody(
            { ui, theme, text: e.props.text },
            e,
            (text) => {
                if (text === null) {
                    return next(e);
                }
                return next({ ...e, props: { ...e.props, text } });
            },
        );
        const columns = (e.viewport?.columns ?? FALLBACK_COLUMNS) - CARD_CHROME;
        let spans = [{ text: CONTINUED, color: theme.colors.dim }];
        const view = await readView(state, e.props);
        if (e.props.isFirstOfReply) {
            spans = replyHeaderCells(view, columns).map((cell, index) => ({
                text: (index > 0 ? SEPARATOR : '') + cell.text,
                color: theme.colors[cell.role],
            }));
        }
        const footer: RenderElement[] = [];
        if (view.stats !== null) {
            const isFast = (await state.session.get()).isFastMode === true;
            const cells = replyFooterCells(view.stats, isFast, columns);
            footer.push(
                ui.line(
                    e,
                    cells.map((cell, index) => ({
                        text: (index > 0 ? SEPARATOR : '') + cell.text,
                        color: theme.colors[cell.role],
                    })),
                ),
            );
        }
        return elements.Box({
            flexDirection: 'column',
            borderStyle: 'round',
            borderColor: theme.colors.dim,
            paddingX: 1,
            children: [ui.line(e, spans), ...body, ...footer],
        });
    });
}
