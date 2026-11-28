/**
 * Agent message surface: a message another agent or teammate sent into the
 * transcript is drawn as a small rounded card. The header (face, sender,
 * model when state knows the agent, elapsed time at the right end) is an
 * absolutely positioned row laid over the box's top border, as in the reply
 * card, and the text is wrapped inside. Rows the person typed and rows with
 * no sender go to the engine untouched. The render hook only reads state.
 */
import type { On, RenderElement, ResolveInput } from 'claude-code';

import { createClock } from '../adapter/clock';
import { createState } from '../adapter/state';
import type { AgentFacts } from '../adapter/state';
import { createUi } from '../adapter/ui';
import type { ColoredSpan } from '../adapter/ui';
import { faceFor } from '../palette/faces';
import { MARKS } from '../palette/glyphs';
import type { GlyphSet } from '../palette/glyphs';
import { resolveTheme } from '../palette/themes';
import type { Theme } from '../palette/themes';
import { formatDuration } from '../render/format';
import { titledTop } from '../render/frame';
import type { Cell } from '../render/layout';
import { displayWidth } from '../render/width';
import type { HudConfig } from '../signals/config';

const SEPARATOR = ` ${MARKS.dot} `;
const FALLBACK_COLUMNS = 80;
const BODY_PAD = 1;
const BORDER_SIDES = 2;
const MIN_BODY = 1;
const TYPED_KINDS: readonly string[] = ['composer', 'bridge', 'sdk'];

const PRIORITY = { sender: 3, model: 2 } as const;

export interface MessageView {
    sender: string;
    model: string | null;
    elapsedMs: number | null;
    glyphs: GlyphSet;
}

/** True when a row carries a named sender other than the person. */
export function isAgentMessage(props: {
    origin: { kind: string };
    from?: { name: string };
}): boolean {
    const name = props.from?.name ?? '';
    return name.length > 0 && !TYPED_KINDS.includes(props.origin.kind);
}

/**
 * Splits text into rows no wider than `columns` by display width: breaks at
 * spaces, honours newlines and cuts a word longer than a row.
 */
export function wrapText(text: string, columns: number): string[] {
    const width = Math.max(MIN_BODY, columns);
    const rows: string[] = [];
    for (const paragraph of text.split('\n')) {
        rows.push(...wrapParagraph(paragraph, width));
    }
    return rows;
}

function wrapParagraph(paragraph: string, width: number): string[] {
    const rows: string[] = [];
    let current = '';
    for (const word of paragraph.split(' ')) {
        const joined = current.length === 0 ? word : `${current} ${word}`;
        if (displayWidth(joined) <= width) {
            current = joined;
            continue;
        }
        if (current.length > 0) {
            rows.push(current);
        }
        const pieces = cutWord(word, width);
        current = pieces.pop() ?? '';
        rows.push(...pieces);
    }
    rows.push(current);
    return rows;
}

function cutWord(word: string, width: number): string[] {
    const pieces: string[] = [];
    let current = '';
    for (const glyph of word) {
        if (displayWidth(current + glyph) > width && current.length > 0) {
            pieces.push(current);
            current = '';
        }
        current += glyph;
    }
    pieces.push(current);
    return pieces;
}

/**
 * The top border without its two corners: the header row laid over the
 * border is exactly as wide as the space between them.
 */
export function messageHeaderRow(view: MessageView, columns: number): Cell[] {
    const face = faceFor(view.model ?? '', null, view.glyphs);
    const title: Cell[] = [
        {
            text: `${face.icon} ${view.sender}`,
            priority: PRIORITY.sender,
            role: face.hue,
        },
    ];
    if (view.model !== null) {
        title.push(
            { text: SEPARATOR, priority: 1, role: 'dim' },
            { text: view.model, priority: PRIORITY.model, role: 'text' },
        );
    }
    const tail: Cell[] = [];
    if (view.elapsedMs !== null) {
        tail.push({
            text: formatDuration(view.elapsedMs),
            priority: 1,
            role: 'dim',
        });
    }
    const top = titledTop(title, tail, columns);
    const first = top[0];
    const last = top.at(-1);
    return top.map((cell) => {
        if (cell === first) {
            return { ...cell, text: cell.text.slice(1) };
        }
        if (cell === last) {
            return { ...cell, text: cell.text.slice(0, -1) };
        }
        return cell;
    });
}

function findAgent(
    agents: readonly AgentFacts[],
    name: string,
): AgentFacts | null {
    const found = agents.findLast(
        (agent) => agent.name === name || agent.type === name,
    );
    return found ?? null;
}

export function messageView(
    agent: AgentFacts | null,
    clock: { sender: string; now: number; glyphs: GlyphSet },
): MessageView {
    const { sender, now, glyphs } = clock;
    let elapsedMs: number | null = null;
    if (agent !== null) {
        elapsedMs = Math.max(0, (agent.endedAt ?? now) - agent.startedAt);
    }
    return { sender, model: agent?.model ?? null, elapsedMs, glyphs };
}

function paint(cells: readonly Cell[], theme: Theme): ColoredSpan[] {
    return cells.map((cell) => ({
        text: cell.text,
        color: theme.colors[cell.role],
    }));
}

export function registerAgentMessage(on: On, config: HudConfig): void {
    on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
        const sender = e.props.from?.name ?? '';
        if (!isAgentMessage(e.props)) {
            return next(e);
        }
        const state = createState($);
        const agent = findAgent(await state.agents.get(), sender);
        const now = await createClock($).now();
        const view = messageView(agent, { sender, now, glyphs: config.glyphs });
        const columns = e.viewport?.columns ?? FALLBACK_COLUMNS;
        return drawCard(createUi($), e, {
            view,
            text: e.props.text,
            theme: resolveTheme(config.theme),
            columns,
        });
    });
}

interface CardInput {
    view: MessageView;
    text: string;
    theme: Theme;
    columns: number;
}

function drawCard(
    ui: ReturnType<typeof createUi>,
    e: ResolveInput,
    input: CardInput,
): RenderElement {
    const { view, theme, columns } = input;
    const inner = columns - BORDER_SIDES;
    const rows = wrapText(input.text, inner - BODY_PAD * BORDER_SIDES);
    const elements = ui.elements(e);
    const card = elements.Box({
        flexDirection: 'column',
        borderStyle: 'round',
        borderColor: theme.colors.border,
        paddingX: BODY_PAD,
        children: rows.map((row) =>
            ui.line(e, [{ text: row, color: theme.colors.text }]),
        ),
    });
    const title = elements.Box({
        position: 'absolute',
        top: 0,
        left: 1,
        width: inner,
        children: [ui.line(e, paint(messageHeaderRow(view, columns), theme))],
    });
    return elements.Box({ flexDirection: 'column', children: [card, title] });
}
