/**
 * Row builders for the question header: a title row, then rows with a dim
 * label column (decides, blocks, pick, trade, history, cache), each drawn only
 * when the mod holds real data for it. Widths are caps in columns, counted by
 * the plan the caller picks.
 */
import type {
    AgentFacts,
    QuestionsState,
    StepState,
    TurnState,
} from '../adapter/state';
import { MARKS, toolGlyph } from '../palette/glyphs';
import type { GlyphSet } from '../palette/glyphs';
import type { ColorRole, Theme } from '../palette/themes';
import { formatDuration } from '../render/format';
import { LABEL_WIDTH, labelledRow } from '../render/groups';
import type { Cell } from '../render/layout';
import { displayWidth, truncate } from '../render/width';
import { summarizeCache } from '../signals/cache';
import type { HudConfig } from '../signals/config';
import { closestAnswer } from '../signals/question_match';

const MIN_WHY = 8;
const PRIORITY = { first: 3, second: 2, last: 1 } as const;
const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;
const SECOND_DIGITS = 2;

const SENTENCE_BREAK = /(?<=[.;!])\s+/u;
const COST_WORDS =
    /\b(costs?|but|slower|downside|trade-?off|risks?|requires?|loses?)\b/iu;
export const RECOMMENDED = /\s*\(recommended\)\s*/iu;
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
    asked: QuestionsState;
    turn: TurnState;
    step: StepState;
    agents: readonly AgentFacts[];
    config: HudConfig;
    theme: Theme;
    glyphs: GlyphSet;
    now: number;
}

export interface Plan {
    decides: number;
    pick: number;
    hint: boolean;
}

export interface RowContext {
    view: AskView;
    question: AskQuestion;
    width: number;
    plan: Plan;
}

function cell(text: string, role: ColorRole, priority = 1): Cell {
    return { text, priority, role };
}

function plural(count: number, noun: string): string {
    return `${String(count)} ${noun}${count === 1 ? '' : 's'}`;
}

function titleRow(view: AskView): Cell[] {
    const mark = toolGlyph('Agent', view.glyphs).glyph;
    const which = plural(view.questions.length, 'question');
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

export function buildRows(ctx: RowContext, option: AskOption | null): Cell[][] {
    const rows: Cell[][] = [
        titleRow(ctx.view),
        decidesRow(ctx),
        blocksRow(ctx),
    ];
    if (option !== null) {
        rows.push(pickRow(ctx, option), tradeRow(ctx, option));
    }
    rows.push(historyRow(ctx), cacheRow(ctx));
    return rows.filter((row) => row.length > 0);
}
