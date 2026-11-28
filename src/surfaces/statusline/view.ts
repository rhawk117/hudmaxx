/**
 * Status line view types: the state the rows read and the builder shape each
 * row follows. They live apart from index.ts so the row modules can import
 * them without importing the module that imports the rows.
 */
import type {
    GitState,
    MeasureState,
    SessionState,
    StepState,
    TurnState,
} from '../../adapter/state';
import type { GlyphSet } from '../../palette/glyphs';
import type { Theme } from '../../palette/themes';
import type { HudConfig } from '../../signals/config';

import type { Group } from './grid';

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
