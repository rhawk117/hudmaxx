/**
 * Status line surface: draws five rows of hudmaxx over the engine's own
 * status line. The render hook only reads state and builds the tree. Each row
 * is a builder in ROWS. A one-second timer started on session start asks for a
 * redraw, so the cache countdown moves.
 */
import type { EngineInterface, On } from 'claude-code';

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
import { fitSegments } from '../../render/layout';
import type { Cell } from '../../render/layout';
import type { HudConfig } from '../../signals/config';

import { buildCacheRow } from './row_cache';
import { buildContextRow } from './row_context';
import { buildIdentityRow } from './row_identity';
import { buildTokensRow } from './row_tokens';
import { buildUsageRow } from './row_usage';

const SEPARATOR = '  ';
const TICK_MS = 1000;

let cancelTick: (() => void) | null = null;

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

export type RowBuilder = (view: StatusView, columns: number) => Cell[];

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

export const ROWS: readonly RowBuilder[] = [
    buildIdentityRow,
    buildTokensRow,
    buildUsageRow,
    buildContextRow,
    buildCacheRow,
];

export function buildRows(
    view: StatusView,
    columns: number,
    maxRows: number,
): Cell[][] {
    const limit = Math.max(0, Math.floor(maxRows));
    return ROWS.slice(0, limit).map((builder) =>
        fitSegments(builder(view, columns), columns, SEPARATOR),
    );
}

async function readView(
    state: State,
    clock: Clock,
    config: HudConfig,
): Promise<StatusView> {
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

function startTicker($: EngineInterface): void {
    cancelTick?.();
    const clock = createClock($);
    // oxlint-disable-next-line unicorn/no-array-callback-reference -- Clock.every is a timer, not an array method
    cancelTick = clock.every(TICK_MS, () => {
        $.ui.invalidate('ui.render');
    });
}

export function registerStatusLine(on: On, config: HudConfig): void {
    on(
        'classic.SessionStart',
        { source: ['startup', 'resume', 'clear', 'fork', 'compact'] },
        async ($, e, next) => {
            startTicker($);
            return next(e);
        },
    );
    on('ui.render', { component: 'StatusLine' }, async ($, e) => {
        const { state, ui, clock } = createDeps($);
        const view = await readView(state, clock, config);
        const rows = buildRows(view, e.props.columns, e.props.maxRows);
        const table = ui.elements(e);
        const lines = rows.map((cells) => {
            const spans = cells.flatMap((cell, index) => {
                const color = view.theme.colors[cell.role];
                const separator = index > 0 ? SEPARATOR : '';
                return [{ text: separator + cell.text, color }];
            });
            return ui.line(e, spans);
        });
        return table.Box({ flexDirection: 'column', children: lines });
    });
}
