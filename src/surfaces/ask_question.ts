// oxlint-disable max-lines -- row builders and the plan loop belong here; a split needs a new file outside this task
/**
 * Question header surface: an amber round-bordered box drawn above the
 * AskUserQuestion dialog. A title row, then rows with a dim label column
 * (decides, blocks, pick, trade, history, cache, live), each drawn only when
 * the mod holds real data for it. The engine's dialog follows once, below.
 * The render hook only reads state and builds the tree; no element carries a
 * size or position. The engine counts the tree at 40 columns, a Text of w
 * columns as floor(w / 40) + 1 rows (found by a mounted test), so a row
 * holds up to 39 columns for one counted row and 79 for two. The decides and
 * pick rows take a second counted row, then the cache hint takes its place
 * on the cache row, while the 10 rows inside the border allow it.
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
const TEXT_ROWS = HEADER_MAX_ROWS - BORDER_ROWS;
const MIN_WHY = 8;
const PRIORITY = { first: 3, second: 2, last: 1 } as const;
const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;
const SECOND_DIGITS = 2;

const SENTENCE_BREAK = /(?<=[.;!])\s+/u;
const COST_WORDS =
    /\b(costs?|but|slower|downside|trade-?off|risks?|requires?|loses?)\b/iu;
const RECOMMENDED = /\s*\(recommended\)\s*/iu;
const RECOMMENDED_SUFFIX = /\s*\(Recommended\)$/u;
const LIST_SEPARATOR = ` ${MARKS.dot} `;
const HINT = 'answer before it cools';
const HINT_ROWS = 2;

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

interface Plan {
    decides: number;
    pick: number;
    hint: boolean;
}

interface RowContext {
    view: AskView;
    question: AskQuestion;
    width: number;
    plan: Plan;
}

const PLANS: readonly Plan[] = [
    { decides: 2, pick: 2, hint: true },
    { decides: 2, pick: 2, hint: false },
    { decides: 2, pick: 1, hint: false },
    { decides: 1, pick: 1, hint: false },
];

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

function rowCap(ctx: RowContext, rows: number): number {
    return rows * ctx.width - 1;
}

function bodyCap(ctx: RowContext, rows = 1): number {
    return rowCap(ctx, rows) - LABEL_WIDTH;
}

interface Fact {
    label: string;
    cells: Cell[];
    rows?: number;
}

function factRow(ctx: RowContext, fact: Fact): Cell[] {
    const cap = rowCap(ctx, fact.rows ?? 1);
    return labelledRow(fact.label, [{ cells: fact.cells, priority: 1 }], cap);
}

function decidesRow(ctx: RowContext): Cell[] {
    const { header, text } = ctx.question;
    const whole = header === '' ? text : `${header}: ${text}`;
    const rows = ctx.plan.decides;
    const shown = truncate(whole, bodyCap(ctx, rows));
    return factRow(ctx, {
        label: 'decides',
        cells: [cell(shown, 'text')],
        rows,
    });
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
    return factRow(ctx, {
        label: 'blocks',
        cells: [
            cell(who, 'text', PRIORITY.first),
            cell(`turn ${String(turn.number)}`, 'dim', PRIORITY.second),
            cell(`open ${open}`, 'dim'),
        ],
    });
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
    const rows = ctx.plan.pick;
    const body = bodyCap(ctx, rows);
    const name = truncate(option.label.replace(RECOMMENDED, ''), body);
    const cells = [cell(name, 'accent', PRIORITY.second)];
    const { why } = splitDescription(option.description);
    const left = body - displayWidth(name) - displayWidth(LIST_SEPARATOR);
    if (why !== '' && left >= MIN_WHY) {
        cells.push(cell(truncate(why, left), 'text'));
    }
    return factRow(ctx, { label: `${MARKS.star} pick`, cells, rows });
}

function tradeRow(ctx: RowContext, option: AskOption): Cell[] {
    const { cost } = splitDescription(option.description);
    if (cost === '') {
        return [];
    }
    const shown = truncate(`- ${cost}`, bodyCap(ctx));
    return factRow(ctx, { label: 'trade', cells: [cell(shown, 'text')] });
}

function historyRow(ctx: RowContext): Cell[] {
    const past = closestAnswer(ctx.question.text, ctx.view.asked.recent);
    if (past === null) {
        return [];
    }
    const ago = formatDuration(Math.max(0, ctx.view.now - past.at));
    const lead = `${ago} ago ${MARKS.arrow} `;
    const left = Math.max(1, bodyCap(ctx) - displayWidth(lead));
    const shown = `${lead}${truncate(past.answer, left)}`;
    return factRow(ctx, { label: 'history', cells: [cell(shown, 'text')] });
}

function countdown(ms: number): string {
    const seconds = Math.floor(ms / MS_PER_SECOND);
    const minutes = String(Math.floor(seconds / SECONDS_PER_MINUTE));
    const rest = String(seconds % SECONDS_PER_MINUTE);
    return `${minutes}:${rest.padStart(SECOND_DIGITS, '0')}`;
}

function cacheRow(ctx: RowContext): Cell[] {
    const { msLeft } = summarizeCache(ctx.view.step.requests, ctx.view.now);
    if (msLeft === null) {
        return [];
    }
    if (msLeft === 0) {
        return factRow(ctx, {
            label: 'cache',
            cells: [cell(`${MARKS.cache} cold`, 'bad')],
        });
    }
    const warm = `${MARKS.cache} warm ${countdown(msLeft)}`;
    const cells = [cell(warm, 'ok')];
    let hintRows = 1;
    if (ctx.plan.hint) {
        hintRows = HINT_ROWS;
        cells.push(cell(HINT, 'dim'));
    }
    return factRow(ctx, { label: 'cache', cells, rows: hintRows });
}

function liveRow(ctx: RowContext): Cell[] {
    const { view } = ctx;
    if (view.active === null) {
        return [];
    }
    const groups = view.questions.map((_question, index) => {
        const isDone = view.active !== null && index < view.active;
        const status = isDone ? 'running' : 'idle';
        const text = `Q${String(index + 1)} ${statusGlyph(status, view.glyphs)}`;
        const priority = view.questions.length - index;
        return { cells: [cell(text, 'text', priority)], priority };
    });
    return labelledRow('live', groups, rowCap(ctx, 1));
}

function countedRows(row: readonly Cell[], width: number): number {
    const text = row.map((part) => part.text).join('');
    return Math.floor(displayWidth(text) / width) + 1;
}

function totalRows(rows: readonly Cell[][], width: number): number {
    return rows.reduce((sum, row) => sum + countedRows(row, width), 0);
}

function buildRows(ctx: RowContext, option: AskOption | null): Cell[][] {
    const rows: Cell[][] = [
        titleRow(ctx.view),
        decidesRow(ctx),
        blocksRow(ctx),
    ];
    if (option !== null) {
        rows.push(pickRow(ctx, option), tradeRow(ctx, option));
    }
    rows.push(historyRow(ctx), cacheRow(ctx), liveRow(ctx));
    return rows.filter((row) => row.length > 0);
}

/**
 * The rows inside the border. The engine counts a Text of w columns as
 * floor(w / 40) + 1 rows, and allows 12 rows with the border: the richest
 * plan that fits the ten rows inside is drawn, and a row left over is cut.
 * A view with no question yields no rows.
 */
export function questionHeaderRows(view: AskView, columns: number): Cell[][] {
    const question = view.questions[view.active ?? 0];
    if (question === undefined) {
        return [];
    }
    const width = Math.min(columns, HEADER_COLUMNS);
    const option =
        question.options.find((item) => RECOMMENDED.test(item.label)) ?? null;
    let rows: Cell[][] = [];
    for (const plan of PLANS) {
        rows = buildRows({ view, question, width, plan }, option);
        if (totalRows(rows, width) <= TEXT_ROWS) {
            return rows;
        }
    }
    while (rows.length > 1 && totalRows(rows, width) > TEXT_ROWS) {
        rows.pop();
    }
    return rows;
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

function starOption(option: unknown): unknown {
    if (!isRecord(option) || typeof option.label !== 'string') {
        return option;
    }
    if (!RECOMMENDED_SUFFIX.test(option.label)) {
        return option;
    }
    const name = option.label.replace(RECOMMENDED_SUFFIX, '');
    return { ...option, label: `${MARKS.star} ${name}` };
}

function starQuestion(question: unknown): unknown {
    if (!isRecord(question) || !Array.isArray(question.options)) {
        return question;
    }
    return { ...question, options: question.options.map(starOption) };
}

/**
 * A copy of the tool's questions in which an option label ending in
 * "(Recommended)" shows a star in place of that suffix. Every other field and
 * option is kept, and a label only gets shorter, so the schema still fits.
 */
export function starQuestions<T>(questions: T): T {
    if (!Array.isArray(questions)) {
        return questions;
    }
    return questions.map((item) => starQuestion(item)) as T;
}

export function registerAskQuestion(on: On, config: HudConfig): void {
    on('ui.render', { component: 'AskUserQuestion' }, async ($, e, next) => {
        const deps = createDeps($);
        const view = await readView(deps, config, e.props.questions);
        const rows = questionHeaderRows(
            view,
            e.viewport?.columns ?? HEADER_COLUMNS,
        );
        const starred = starQuestions(e.props.questions);
        const engine = await next({
            ...e,
            props: { ...e.props, questions: starred },
        });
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
