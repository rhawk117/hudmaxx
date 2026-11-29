/**
 * Question header surface: an amber round-bordered box drawn above the
 * AskUserQuestion dialog. A title row, then rows with a dim label column
 * (decides, blocks, pick, trade, history, cache), each drawn only when the
 * mod holds real data for it; the row builders live in ask_rows.ts. The
 * engine's dialog follows once, below.
 * The render hook only reads state and builds the tree; no element carries a
 * size or position. The engine counts the tree at 40 columns, a Text of w
 * columns as floor(w / 40) + 1 rows (found by a mounted test), so a row
 * holds up to 39 columns for one counted row and 79 for two. The decides and
 * pick rows take a second counted row, then the cache hint takes its place
 * on the cache row, while the 10 rows inside the border allow it.
 */
import type { ElementTable, On, RenderElement } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';
import { resolveTheme } from '../palette/themes';
import type { Theme } from '../palette/themes';
import type { Cell } from '../render/layout';
import { displayWidth } from '../render/width';
import type { HudConfig } from '../signals/config';
import { RECOMMENDED, buildRows } from './ask_rows';
import type { AskOption, AskQuestion, AskView, Plan } from './ask_rows';

export type { AskOption, AskQuestion, AskView } from './ask_rows';

export const HEADER_MAX_ROWS = 12;
export const HEADER_COLUMNS = 40;

const BORDER_ROWS = 2;
const TEXT_ROWS = HEADER_MAX_ROWS - BORDER_ROWS;

const PLANS: readonly Plan[] = [
    { decides: 2, pick: 2, hint: true },
    { decides: 2, pick: 2, hint: false },
    { decides: 2, pick: 1, hint: false },
    { decides: 1, pick: 1, hint: false },
];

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

function countedRows(row: readonly Cell[], width: number): number {
    const text = row.map((part) => part.text).join('');
    return Math.floor(displayWidth(text) / width) + 1;
}

function totalRows(rows: readonly Cell[][], width: number): number {
    return rows.reduce((sum, row) => sum + countedRows(row, width), 0);
}

/**
 * The rows inside the border. The engine counts a Text of w columns as
 * floor(w / 40) + 1 rows, and allows 12 rows with the border: the richest
 * plan that fits the ten rows inside is drawn, and a row left over is cut.
 * A view with no question yields no rows.
 */
export function questionHeaderRows(view: AskView, columns: number): Cell[][] {
    const [question] = view.questions;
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
