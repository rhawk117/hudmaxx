/**
 * Status line surface: draws three rows of hudmaxx over the engine's own
 * status line. The render hook only reads state and builds the tree. Each row
 * is a labelled builder in ROWS that returns groups; grid.ts lines the groups
 * up across the rows. The view reads the tick atom the hub ticker writes each
 * second, so the cache countdown moves without a timer here.
 */
import type {
    ElementTable,
    EngineInterface,
    On,
    RenderElement,
} from 'claude-code';

import { createClock } from '../../adapter/clock';
import type { Clock } from '../../adapter/clock';
import { createState } from '../../adapter/state';
import type {
    GitState,
    HudState as State,
    MeasureState,
    SessionState,
    StepState,
    TurnState,
} from '../../adapter/state';
import { createUi } from '../../adapter/ui';
import type { Ui } from '../../adapter/ui';
import type { GlyphSet } from '../../palette/glyphs';
import { resolveTheme } from '../../palette/themes';
import type { Theme } from '../../palette/themes';
import type { Cell } from '../../render/layout';
import type { HudConfig } from '../../signals/config';

import { buildGrid } from './grid';
import type { Group } from './grid';
import { buildCacheRow } from './row_cache';
import { buildIdentityRow } from './row_identity';
import { buildTokensRow } from './row_tokens';

export interface StatusView {
    session: SessionState;
    turn: TurnState;
    step: StepState;
    measure: MeasureState;
    git: GitState;
    config: HudConfig;
    theme: Theme;
    glyphs: GlyphSet;
    now: number;
}

export type RowBuilder = (view: StatusView) => Group[];

export interface RowSpec {
    label: string;
    build: RowBuilder;
}

interface StatusDeps {
    state: State;
    ui: Ui;
    clock: Clock;
}

function createDeps($: EngineInterface): StatusDeps {
    return {
        state: createState($),
        ui: createUi($),
        clock: createClock($),
    };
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

function paintCell(
    table: ElementTable,
    view: StatusView,
    cell: Cell,
): RenderElement {
    const props: Parameters<typeof table.Text>[0] = {
        children: [cell.text],
        color: view.theme.colors[cell.role],
    };
    if (cell.bold === true) {
        props.weight = 'bold';
    }
    if (cell.italic === true) {
        props.italic = true;
    }
    return table.Text(props);
}

export function registerStatusLine(on: On, config: HudConfig): void {
    on('ui.render', { component: 'StatusLine' }, async ($, e) => {
        const { state, ui, clock } = createDeps($);
        const view = await readView(state, clock, config);
        const rows = buildRows(view, e.props.columns, e.props.maxRows);
        const table = ui.elements(e);
        const lines = rows.map((cells) => {
            const children = cells.map((cell) => paintCell(table, view, cell));
            return table.Box({ flexDirection: 'row', children });
        });
        return table.Box({ flexDirection: 'column', children: lines });
    });
}
