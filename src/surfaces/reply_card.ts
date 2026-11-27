/**
 * Reply card surface: wraps each assistant reply block in a rounded box with
 * a header set inside its top border (agent, model, effort, thinking, turn,
 * with the elapsed time at the right end). The top and bottom lines are drawn
 * as text and the sides are left open, because Box has no border-title prop.
 * The body is the engine's own drawing, awaited once, so code blocks inside
 * a reply are still handed to the code block surface. The render hook only
 * reads state and builds the tree.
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
import type { ColoredSpan, Ui } from '../adapter/ui';
import { resolveTheme } from '../palette/themes';
import type { Theme } from '../palette/themes';
import { splitCallouts } from '../render/callouts';
import type { ReplyPart } from '../render/callouts';
import { plainBottom, ruleLine, titledTop } from '../render/frame';
import { fitSegments } from '../render/layout';
import type { Cell } from '../render/layout';
import { displayWidth } from '../render/width';
import type { HudConfig } from '../signals/config';

import { replyFooterCells } from './reply_footer';

const SEPARATOR = ' · ';
const AGENT_MARK = '◆';
const MAIN_AGENT = 'main';
const CONTINUED = 'continued';
const FALLBACK_COLUMNS = 80;
const BODY_PAD = 1;
const PADDED_SIDES = 2;
const SECONDS_WIDTH = 2;
const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;
const TAIL_FRAME = 9;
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
}

interface ReplyDeps {
    state: State;
    ui: Ui;
}

function createDeps($: EngineInterface): ReplyDeps {
    return { state: createState($), ui: createUi($) };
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
    const minutes = Math.floor(total / SECONDS_PER_MINUTE);
    const seconds = String(total % SECONDS_PER_MINUTE).padStart(
        SECONDS_WIDTH,
        '0',
    );
    return `${String(minutes)}:${seconds}`;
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
    const joined: Cell[] = [];
    for (const [index, cell] of cells.entries()) {
        if (index > 0) {
            joined.push({ text: SEPARATOR, priority: 1, role: 'dim' });
        }
        joined.push(cell);
    }
    return joined;
}

function titleCells(view: ReplyView, stats: ReplyStats, turn: number): Cell[] {
    return [
        {
            text: `${AGENT_MARK} ${view.agentName}`,
            priority: PRIORITY.agent,
            role: 'accent',
        },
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
    const agent: Cell = {
        text: `${AGENT_MARK} ${view.agentName}`,
        priority: PRIORITY.agent,
        role: 'accent',
    };
    if (view.stats === null || view.turn === null) {
        return { title: [agent], tail: [] };
    }
    const tail: Cell[] = [
        {
            text: elapsedText(view.stats.apiMs),
            priority: 1,
            role: 'dim',
        },
    ];
    const room = columns - TAIL_FRAME - displayWidth(tail[0]?.text ?? '');
    const fitted = fitSegments(
        titleCells(view, view.stats, view.turn),
        room,
        SEPARATOR,
    );
    return { title: withSeparators(fitted), tail };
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

async function readView(state: State, messageId: string): Promise<ReplyView> {
    const replies = await state.replies.get();
    const stats = findReplyStats(replies, messageId);
    const agents = await state.agents.get();
    return {
        stats,
        agentName: agentNameOf(stats, agents),
        turn: stats?.turn ?? null,
    };
}

function paint(cells: readonly Cell[], theme: Theme): ColoredSpan[] {
    return cells.map((cell) => ({
        text: cell.text,
        color: theme.colors[cell.role],
    }));
}

interface FooterInput {
    state: State;
    stats: ReplyStats | null;
    columns: number;
}

async function footerRows(
    ctx: CalloutCtx,
    e: ResolveInput,
    input: FooterInput,
): Promise<RenderElement[]> {
    const { state, stats, columns } = input;
    if (stats === null) {
        return [];
    }
    const { ui, theme } = ctx;
    const isFast = (await state.session.get()).isFastMode === true;
    const cells = replyFooterCells(
        stats,
        isFast,
        columns - PADDED_SIDES * BODY_PAD,
    );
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
            return next(e);
        }
        const { state, ui } = createDeps($);
        const theme = resolveTheme(config.theme);
        const ctx = { ui, theme, text: e.props.text };
        const body = await drawBody(ctx, e, (text) => {
            if (text === null) {
                return next(e);
            }
            return next({ ...e, props: { ...e.props, text } });
        });
        const columns = e.viewport?.columns ?? FALLBACK_COLUMNS;
        const view = await readView(state, e.requestId);
        let top = titledTop(
            [{ text: CONTINUED, priority: 1, role: 'dim' }],
            [],
            columns,
        );
        if (e.props.isFirstOfReply) {
            const header = replyHeaderCells(view, columns);
            top = titledTop(header.title, header.tail, columns);
        }
        const footer = await footerRows(ctx, e, {
            state,
            stats: view.stats,
            columns,
        });
        return ui.elements(e).Box({
            flexDirection: 'column',
            children: [
                ui.line(e, paint(top, theme)),
                ui.elements(e).Box({
                    flexDirection: 'column',
                    paddingX: BODY_PAD,
                    children: body,
                }),
                ...footer,
                ui.line(e, paint(plainBottom(columns), theme)),
            ],
        });
    });
}
