/**
 * The shape of one theme: its base colour roles, its background and the
 * twelve hue seeds the other named hues are mixed from. Each theme is one
 * ThemeSpec in its own file under theme_specs.
 */
import type { Seed } from './hues';

export const BASE_COLOR_ROLES = [
    'text',
    'dim',
    'accent',
    'border',
    'ok',
    'warn',
    'bad',
    'info',
    'note',
    'warning',
    'spark',
    'toolGrep',
    'toolRead',
    'toolEdit',
    'toolWrite',
    'toolBash',
    'toolGlob',
    'toolAgent',
    'toolWeb',
    'toolMcp',
    'toolOther',
    'gradeA',
    'gradeB',
    'gradeC',
    'gradeD',
    'gradeF',
    'agentGeneral',
    'agentExplore',
    'agentPlan',
    'agentOther',
] as const;

export type BaseColorRole = (typeof BASE_COLOR_ROLES)[number];

export interface ThemeSpec {
    id: string;
    label: string;
    /** Kept so a test can prove no hue disappears into the background. */
    background: string;
    colors: Readonly<Record<BaseColorRole, string>>;
    seed: Seed;
}
