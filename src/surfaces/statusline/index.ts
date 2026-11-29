/**
 * Status line surface: draws three rows of hudmaxx over the engine's own
 * status line. The render hook only reads state and builds the tree. Each row
 * is a labelled builder in ROWS that returns groups; grid.ts lines the groups
 * up across the rows. The view reads the tick atom the hub ticker writes each
 * second, so the cache countdown moves without a timer here.
 */
import type { ElementTable, On, RenderElement } from 'claude-code';

import type { Clock } from '../../adapter/clock';
import { createDeps } from '../../adapter/deps';
import type { HudState as State } from '../../adapter/state';
import { resolveTheme } from '../../palette/themes';
import type { Cell } from '../../render/layout';
import { paintCell } from '../../render/paint';
import type { HudConfig } from '../../signals/config';

import { buildGrid } from './grid';
import { buildCacheRow } from './row_cache';
import { buildIdentityRow } from './row_identity';
import { buildTokensRow } from './row_tokens';
import type { RowBuilder, StatusView } from './view';

export type { RowBuilder, StatusView } from './view';

export interface RowSpec {
    label: string;
    build: RowBuilder;
}

export const ROWS: readonly RowSpec[] = [
    { label: 'model', build: buildIdentityRow },
    { label: 'tokens', build: buildTokensRow },
    { label: 'cache', build: buildCacheRow },
];

export function buildRows(
    view: StatusView,
    columns: number,
    maxRows: number,
): Cell[][] {
    const rows = ROWS.map((row) => ({
        label: row.label,
        groups: row.build(view),
    }));
    return buildGrid(rows, columns, maxRows);
}

async function readView(
    state: State,
    clock: Clock,
    config: HudConfig,
): Promise<StatusView> {
    await state.tick.get();
    return {
        session: await state.session.get(),
        turn: await state.turn.get(),
        step: await state.step.get(),
        measure: await state.measure.get(),
        git: await state.git.get(),
        config,
        theme: resolveTheme(config.theme),
        glyphs: config.glyphs,
        now: await clock.now(),
    };
}

function cellText(
    table: ElementTable,
    view: StatusView,
    cell: Cell,
): RenderElement {
    const { text, ...style } = paintCell(cell, view.theme);
    return table.Text({ children: [text], ...style });
}

export function registerStatusLine(on: On, config: HudConfig): void {
    on('ui.render', { component: 'StatusLine' }, async ($, e) => {
        const { state, ui, clock } = createDeps($);
        const view = await readView(state, clock, config);
        const rows = buildRows(view, e.props.columns, e.props.maxRows);
        const table = ui.elements(e);
        const lines = rows.map((cells) => {
            const children = cells.map((cell) => cellText(table, view, cell));
            return table.Box({ flexDirection: 'row', children });
        });
        return table.Box({ flexDirection: 'column', children: lines });
    });
}
