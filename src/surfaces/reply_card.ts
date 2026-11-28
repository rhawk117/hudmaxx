/**
 * Reply card surface: wraps each assistant reply block in a closed rounded
 * box. The header (agent, model, effort, thinking, turn, with the elapsed time
 * at the right end) is an absolutely positioned row laid over the box's top
 * border between its corners, because Box has no border-title prop. It is a
 * later sibling of the bordered box in a wrapper. The body
 * is the engine's own drawing, awaited once, so code blocks inside a reply are
 * still handed to the code block surface. The render hook only reads state and
 * builds the tree.
 */
import type { On, RenderElement, ResolveInput } from 'claude-code';

import { createState } from '../adapter/state';
import type {
    AgentFacts,
    HudState as State,
    ReplyStats,
} from '../adapter/state';
import { createUi } from '../adapter/ui';
import type { ColoredSpan, Ui } from '../adapter/ui';
import { faceFor } from '../palette/faces';
import { BOX, MARKS } from '../palette/glyphs';
import type { GlyphSet } from '../palette/glyphs';
import { resolveTheme } from '../palette/themes';
import type { Theme } from '../palette/themes';
import { splitCallouts } from '../render/callouts';
import type { ReplyPart } from '../render/callouts';
import { ruleLine, titledTop } from '../render/frame';
import { fitSegments } from '../render/layout';
import type { Cell } from '../render/layout';
import { displayWidth } from '../render/width';
import type { HudConfig } from '../signals/config';

import { replyFooterCells } from './reply_footer';
import { drawSummary } from './thinking';

const SEPARATOR = ` ${MARKS.dot} `;
const MAIN_AGENT = 'main';
const CONTINUED = 'continued';
const FALLBACK_COLUMNS = 80;
const BODY_PAD = 1;
const PADDED_SIDES = 2;
const BORDER_SIDES = 2;
const SECONDS_WIDTH = 2;
const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;
const TAIL_FRAME = 9;
const CORNERS = new RegExp(`^${BOX.topLeft}|${BOX.topRight}$`, 'u');
const LABELS = { note: 'Note', warning: 'Warning' } as const;

const PRIORITY = {
    agent: 6,
    turn: 5,
    model: 3,
    effort: 2,
    thinking: 1,
} as const;

export interface ReplyView {
    stats: ReplyStats | null;
    agentName: string;
    turn: number | null;
    contextPercent: number | null;
    glyphs: GlyphSet;
}

/**
 * A card is asked for under its message id, and each reply entry lists the
 * ids of the rows its model step stored, so the entry holding the id is the
 * card's own. An entry from an older snapshot has no rows and matches none.
 */
export function findReplyStats(
    replies: readonly ReplyStats[],
    messageId: string,
): ReplyStats | null {
    const found = replies.findLast(
        (reply) =>
            Array.isArray(reply.rows) &&
            reply.agentId === null &&
            reply.rows.includes(messageId),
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

export interface ReplyHeader {
    title: Cell[];
    tail: Cell[];
}

function elapsedText(ms: number): string {
    const total = Math.max(0, Math.floor(ms / MS_PER_SECOND));
    const minutes = String(Math.floor(total / SECONDS_PER_MINUTE));
    const seconds = String(total % SECONDS_PER_MINUTE);
    return `${minutes}:${seconds.padStart(SECONDS_WIDTH, '0')}`;
}

function optionalCell(
    text: string | null,
    priority: number,
    role: Cell['role'],
): Cell[] {
    if (text === null) {
        return [];
    }
    return [{ text, priority, role }];
}

function withSeparators(cells: readonly Cell[]): Cell[] {
    const gap: Cell = { text: SEPARATOR, priority: 1, role: 'dim' };
    return cells.flatMap((cell, index) => (index === 0 ? [cell] : [gap, cell]));
}

function titleCells(agent: Cell, stats: ReplyStats, turn: number): Cell[] {
    return [
        agent,
        ...optionalCell(stats.model, PRIORITY.model, 'text'),
        ...optionalCell(stats.effort, PRIORITY.effort, 'dim'),
        {
            text: stats.isThinking ? 'thinking on' : 'thinking off',
            priority: PRIORITY.thinking,
            role: stats.isThinking ? 'accent' : 'dim',
        },
        {
            text: `turn ${String(turn)}`,
            priority: PRIORITY.turn,
            role: 'text',
        },
    ];
}

/**
 * The title cells and the tail of the top border. Facts drop thinking, then
 * effort, then model; the agent, the turn and the elapsed time stay.
 */
export function replyHeaderCells(
    view: ReplyView,
    columns: number,
): ReplyHeader {
    const face = faceFor(
        view.stats?.model ?? '',
        view.contextPercent,
        view.glyphs,
    );
    const agent: Cell = {
        text: `${face.icon} ${view.agentName}`,
        priority: PRIORITY.agent,
        role: face.hue,
    };
    if (view.stats === null || view.turn === null) {
        return { title: [agent], tail: [] };
    }
    const elapsed = elapsedText(view.stats.apiMs);
    const tail: Cell[] = [{ text: elapsed, priority: 1, role: 'dim' }];
    const room = columns - TAIL_FRAME - displayWidth(elapsed);
    const fitted = fitSegments(
        titleCells(agent, view.stats, view.turn),
        room,
        SEPARATOR,
    );
    return { title: withSeparators(fitted), tail };
}

interface CalloutCtx {
    ui: Ui;
    theme: Theme;
    text: string;
    isFast: boolean;
    columns: number;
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

async function readView(
    state: State,
    messageId: string,
    glyphs: GlyphSet,
): Promise<ReplyView> {
    const replies = await state.replies.get();
    const stats = findReplyStats(replies, messageId);
    const agents = await state.agents.get();
    const measure = await state.measure.get();
    return {
        stats,
        agentName: agentNameOf(stats, agents),
        turn: stats?.turn ?? null,
        contextPercent: measure.contextPercent,
        glyphs,
    };
}

function paint(cells: readonly Cell[], theme: Theme): ColoredSpan[] {
    return cells.map((cell) => ({
        text: cell.text,
        color: theme.colors[cell.role],
    }));
}

/**
 * The top border without its two corners: the header row laid over the
 * border is exactly as wide as the space between them.
 */
export function replyHeaderRow(
    view: ReplyView,
    columns: number,
    options: { isFirst: boolean },
): Cell[] {
    let top = titledTop(
        [{ text: CONTINUED, priority: 1, role: 'dim' }],
        [],
        columns,
    );
    if (options.isFirst) {
        const header = replyHeaderCells(view, columns);
        top = titledTop(header.title, header.tail, columns);
    }
    return top.map((cell) => ({
        ...cell,
        text: cell.text.replace(CORNERS, ''),
    }));
}

function footerRows(
    ctx: CalloutCtx,
    e: ResolveInput,
    view: ReplyView,
): RenderElement[] {
    const { stats, glyphs } = view;
    if (stats === null) {
        return [];
    }
    const { ui, theme, isFast } = ctx;
    const columns = ctx.columns - BORDER_SIDES;
    const cells = replyFooterCells(stats, isFast, {
        columns: columns - PADDED_SIDES * BODY_PAD,
        glyphs,
    });
    return [
        ui.line(e, paint(ruleLine(columns), theme)),
        ui.elements(e).Box({
            paddingX: BODY_PAD,
            children: [ui.line(e, paint(cells, theme))],
        }),
    ];
}

export function registerReplyCard(on: On, config: HudConfig): void {
    on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
        if (e.props.isSummary === true) {
            return drawSummary($, e, config) ?? next(e);
        }
        const state = createState($);
        const ui = createUi($);
        const theme = resolveTheme(config.theme);
        const columns = e.viewport?.columns ?? FALLBACK_COLUMNS;
        const isFast = (await state.session.get()).isFastMode === true;
        const ctx = { ui, theme, text: e.props.text, isFast, columns };
        const body = await drawBody(ctx, e, (text) => {
            if (text === null) {
                return next(e);
            }
            return next({ ...e, props: { ...e.props, text } });
        });
        const view = await readView(state, e.requestId, config.glyphs);
        const isFirst = e.props.isFirstOfReply;
        const header = replyHeaderRow(view, columns, { isFirst });
        const footer = footerRows(ctx, e, view);
        const elements = ui.elements(e);
        const card = elements.Box({
            flexDirection: 'column',
            borderStyle: 'round',
            borderColor: theme.colors.border,
            children: [
                // NOTE(engine-blank-row): the engine draws one blank row above the first line in the normal view; keep it, because a negative marginTop hides the first line in the ctrl+o transcript and a position prop makes the engine refuse the tree.
                elements.Box({
                    flexDirection: 'column',
                    paddingX: BODY_PAD,
                    children: body,
                }),
                ...footer,
            ],
        });
        const title = elements.Box({
            position: 'absolute',
            top: 0,
            left: 1,
            width: columns - BORDER_SIDES,
            children: [ui.line(e, paint(header, theme))],
        });
        return elements.Box({
            flexDirection: 'column',
            children: [card, title],
        });
    });
}
