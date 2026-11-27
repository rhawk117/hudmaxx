/**
 * Question header surface: an amber round-bordered box drawn above the
 * AskUserQuestion dialog. A title row, then rows with a dim label column
 * (decides, blocks, pick, trade, history, cache, live), each drawn only when
 * the mod holds real data for it. The engine's dialog follows once, below.
 * The render hook only reads state and builds the tree; no element carries a
 * size or position, and every row is cut to the room inside the border.
 */
import type {
    ElementTable,
    EngineInterface,
    On,
    RenderElement,
} from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { createState } from '../adapter/state';
import type {
    AgentFacts,
    HudState as State,
    QuestionsState,
    StepState,
    TurnState,
} from '../adapter/state';
import { createUi } from '../adapter/ui';
import type { Ui } from '../adapter/ui';
import { MARKS, statusGlyph, toolGlyph } from '../palette/glyphs';
import type { GlyphSet } from '../palette/glyphs';
import { resolveTheme } from '../palette/themes';
import type { ColorRole, Theme } from '../palette/themes';
import { formatDuration } from '../render/format';
import { LABEL_WIDTH, labelledRow } from '../render/groups';
import type { Cell } from '../render/layout';
import { displayWidth, truncate } from '../render/width';
import { summarizeCache } from '../signals/cache';
import type { HudConfig } from '../signals/config';
import { closestAnswer } from '../signals/question_match';

export const HEADER_MAX_ROWS = 12;
export const HEADER_COLUMNS = 40;

const BORDER_ROWS = 2;
const BORDER_AND_PADDING = 4;
const MIN_WHY = 8;
const PRIORITY = { first: 3, second: 2, last: 1 } as const;
const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;
const SECOND_DIGITS = 2;

const SENTENCE_BREAK = /(?<=[.;!])\s+/u;
const COST_WORDS =
    /\b(costs?|but|slower|downside|trade-?off|risks?|requires?|loses?)\b/iu;
const RECOMMENDED = /\s*\(recommended\)\s*/iu;
const LIST_SEPARATOR = ` ${MARKS.dot} `;

export interface AskOption {
    label: string;
    description: string;
}

export interface AskQuestion {
    header: string;
    text: string;
    options: AskOption[];
}

export interface AskView {
    questions: AskQuestion[];
    active: number | null;
    asked: QuestionsState;
    turn: TurnState;
    step: StepState;
    agents: readonly AgentFacts[];
    config: HudConfig;
    theme: Theme;
    glyphs: GlyphSet;
    now: number;
}

interface RowContext {
    view: AskView;
    question: AskQuestion;
    room: number;
    body: number;
}

interface Deps {
    state: State;
    ui: Ui;
    clock: Clock;
}

function createDeps($: EngineInterface): Deps {
    return { state: createState($), ui: createUi($), clock: createClock($) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function readText(record: Record<string, unknown>, key: string): string {
    const value = record[key];
    return typeof value === 'string' ? value.trim() : '';
}

function parseOptions(raw: unknown): AskOption[] {
    const items: unknown[] = Array.isArray(raw) ? raw : [];
    return items
        .filter((item) => isRecord(item))
        .map((item) => ({
            label: readText(item, 'label'),
            description: readText(item, 'description'),
        }))
        .filter((option) => option.label !== '');
}

export function parseQuestions(raw: readonly unknown[]): AskQuestion[] {
    return raw
        .filter((item) => isRecord(item))
        .map((item) => ({
            header: readText(item, 'header'),
            text: readText(item, 'question'),
            options: parseOptions(item.options),
        }))
        .filter((question) => question.text !== '');
}

function cell(text: string, role: ColorRole, priority = 1): Cell {
    return { text, priority, role };
}

function plural(count: number, noun: string): string {
    return `${String(count)} ${noun}${count === 1 ? '' : 's'}`;
}

function titleRow(view: AskView): Cell[] {
    const mark = toolGlyph('Agent', view.glyphs).glyph;
    const total = view.questions.length;
    let which = plural(total, 'question');
    if (view.active !== null) {
        which = `question ${String(view.active + 1)} of ${String(total)}`;
    }
    const number = String(view.asked.count + 1);
    return [
        cell(`${mark} decision ${number}${LIST_SEPARATOR}${which}`, 'warn'),
    ];
}

function factRow(ctx: RowContext, label: string, cells: Cell[]): Cell[] {
    return labelledRow(label, [{ cells, priority: 1 }], ctx.room);
}

function decidesRow(ctx: RowContext): Cell[] {
    const { header, text } = ctx.question;
    const whole = header === '' ? text : `${header}: ${text}`;
    const shown = truncate(whole, ctx.body);
    return factRow(ctx, 'decides', [cell(shown, 'text')]);
}

function blocksRow(ctx: RowContext): Cell[] {
    const { turn, now } = ctx.view;
    if (!turn.isRunning || turn.startedAt === null) {
        return [];
    }
    const open = formatDuration(Math.max(0, now - turn.startedAt));
    const running = ctx.view.agents.filter((agent) => agent.endedAt === null);
    const who =
        running.length === 0
            ? 'main'
            : `main + ${plural(running.length, 'agent')}`;
    return factRow(ctx, 'blocks', [
        cell(who, 'text', PRIORITY.first),
        cell(`turn ${String(turn.number)}`, 'dim', PRIORITY.second),
        cell(`open ${open}`, 'dim'),
    ]);
}

function splitDescription(description: string): { why: string; cost: string } {
    const sentences = description
        .split(SENTENCE_BREAK)
        .map((sentence) => sentence.trim())
        .filter((sentence) => sentence !== '');
    const cost = sentences.find((sentence) => COST_WORDS.test(sentence));
    const rest = sentences.filter((sentence) => sentence !== cost);
    return { why: rest.join(' '), cost: cost ?? '' };
}

function pickRow(ctx: RowContext, option: AskOption): Cell[] {
    const name = truncate(option.label.replace(RECOMMENDED, ''), ctx.body);
    const cells = [cell(name, 'accent', PRIORITY.second)];
    const { why } = splitDescription(option.description);
    const left = ctx.body - displayWidth(name) - displayWidth(LIST_SEPARATOR);
    if (why !== '' && left >= MIN_WHY) {
        cells.push(cell(truncate(why, left), 'text'));
    }
    return factRow(ctx, `${MARKS.star} pick`, cells);
}

function tradeRow(ctx: RowContext, option: AskOption): Cell[] {
    const { cost } = splitDescription(option.description);
    if (cost === '') {
        return [];
    }
    const shown = truncate(`- ${cost}`, ctx.body);
    return factRow(ctx, 'trade', [cell(shown, 'text')]);
}

function historyRow(ctx: RowContext): Cell[] {
    const past = closestAnswer(ctx.question.text, ctx.view.asked.recent);
    if (past === null) {
        return [];
    }
    const ago = formatDuration(Math.max(0, ctx.view.now - past.at));
    const lead = `${ago} ago ${MARKS.arrow} `;
    const left = Math.max(1, ctx.body - displayWidth(lead));
    const shown = `${lead}${truncate(past.answer, left)}`;
    return factRow(ctx, 'history', [cell(shown, 'text')]);
}

function countdown(ms: number): string {
    const seconds = Math.floor(ms / MS_PER_SECOND);
    const minutes = String(Math.floor(seconds / SECONDS_PER_MINUTE));
    const rest = String(seconds % SECONDS_PER_MINUTE);
    return `${minutes}:${rest.padStart(SECOND_DIGITS, '0')}`;
}

function cacheRows(ctx: RowContext): Cell[][] {
    const { msLeft } = summarizeCache(ctx.view.step.requests, ctx.view.now);
    if (msLeft === null) {
        return [];
    }
    if (msLeft === 0) {
        return [factRow(ctx, 'cache', [cell(`${MARKS.cache} cold`, 'bad')])];
    }
    const warm = `${MARKS.cache} warm ${countdown(msLeft)}`;
    return [
        factRow(ctx, 'cache', [cell(warm, 'ok')]),
        factRow(ctx, '', [cell('answer before it cools', 'dim')]),
    ];
}

function liveRow(ctx: RowContext): Cell[] {
    const { view } = ctx;
    const groups = view.questions.map((_question, index) => {
        const isDone = view.active !== null && index < view.active;
        const status = isDone ? 'running' : 'idle';
        const text = `Q${String(index + 1)} ${statusGlyph(status, view.glyphs)}`;
        const priority = view.questions.length - index;
        return { cells: [cell(text, 'text', priority)], priority };
    });
    return labelledRow('live', groups, ctx.room);
}

/**
 * The rows inside the border, each at most the room of a 40 column box less
 * its border and padding. Never more rows than HEADER_MAX_ROWS leaves once
 * the border is counted. A view with no question yields no rows.
 */
export function questionHeaderRows(view: AskView, columns: number): Cell[][] {
    const question = view.questions[view.active ?? 0];
    if (question === undefined) {
        return [];
    }
    const width = Math.min(columns, HEADER_COLUMNS);
    const room = width - BORDER_AND_PADDING;
    const ctx: RowContext = { view, question, room, body: room - LABEL_WIDTH };
    const option =
        question.options.find((item) => RECOMMENDED.test(item.label)) ?? null;
    const rows: Cell[][] = [titleRow(view), decidesRow(ctx), blocksRow(ctx)];
    if (option !== null) {
        rows.push(pickRow(ctx, option), tradeRow(ctx, option));
    }
    rows.push(historyRow(ctx), ...cacheRows(ctx), liveRow(ctx));
    return rows
        .filter((row) => row.length > 0)
        .slice(0, HEADER_MAX_ROWS - BORDER_ROWS);
}

async function readView(
    deps: Deps,
    config: HudConfig,
    raw: readonly unknown[],
): Promise<AskView> {
    const { state, clock } = deps;
    const turn = await state.turn.get();
    const tick = await state.tick.get();
    const wallNow = await clock.now();
    return {
        questions: parseQuestions(raw),
        active: null,
        asked: await state.questions.get(),
        turn,
        step: await state.step.get(),
        agents: await state.agents.get(),
        config,
        theme: resolveTheme(config.theme),
        glyphs: config.glyphs,
        now: turn.isRunning && tick.at > 0 ? tick.at : wallNow,
    };
}

/**
 * One row is one Text holding a Text span per cell: a row Box of many Texts
 * counts as many rows against the dialog's 12-row limit.
 */
function paintRow(
    table: ElementTable,
    theme: Theme,
    row: readonly Cell[],
): RenderElement {
    return table.Text({
        children: row.map((part) =>
            table.Text({
                children: [part.text],
                color: theme.colors[part.role],
            }),
        ),
    });
}

export function registerAskQuestion(on: On, config: HudConfig): void {
    on('ui.render', { component: 'AskUserQuestion' }, async ($, e, next) => {
        const deps = createDeps($);
        const view = await readView(deps, config, e.props.questions);
        const rows = questionHeaderRows(
            view,
            e.viewport?.columns ?? HEADER_COLUMNS,
        );
        const engine = await next(e);
        if (rows.length === 0) {
            return engine;
        }
        const table = deps.ui.elements(e);
        const header = table.Box({
            flexDirection: 'column',
            borderStyle: 'round',
            borderColor: view.theme.colors.warn,
            paddingX: 1,
            children: rows.map((row) => paintRow(table, view.theme, row)),
        });
        return table.Box({
            flexDirection: 'column',
            children: [header, engine],
        });
    });
}
