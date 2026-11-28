/**
 * Theme registry. Colour values live here (base roles) and in hues.ts (the
 * per-theme hue seeds); surfaces ask for a role and never hold a hex value.
 * A theme is one object in THEMES and needs a seed entry in hues.ts.
 */

import { HUE_NAMES, huesFor, type SyntaxRole } from './hues';

export { SYNTAX_ROLES } from './hues';
export type { SyntaxRole } from './hues';

const BASE_COLOR_ROLES = [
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

export const COLOR_ROLES = [...BASE_COLOR_ROLES, ...HUE_NAMES] as const;

export type ColorRole = (typeof COLOR_ROLES)[number];

export interface Theme {
    id: string;
    label: string;
    colors: Readonly<Record<ColorRole, string>>;
    syntax: Readonly<Record<SyntaxRole, string>>;
}

interface BaseTheme {
    id: string;
    label: string;
    colors: Readonly<Record<(typeof BASE_COLOR_ROLES)[number], string>>;
}

const TOKYO_NIGHT: BaseTheme = {
    id: 'tokyo-night',
    label: 'Tokyo Night',
    colors: {
        text: '#c0caf5',
        dim: '#565f89',
        accent: '#7aa2f7',
        border: '#3b4261',
        ok: '#9ece6a',
        warn: '#e0af68',
        bad: '#f7768e',
        info: '#7dcfff',
        note: '#bb9af7',
        warning: '#ff9e64',
        spark: '#7aa2f7',
        toolGrep: '#7dcfff',
        toolRead: '#7aa2f7',
        toolEdit: '#e0af68',
        toolWrite: '#ff9e64',
        toolBash: '#9ece6a',
        toolGlob: '#73daca',
        toolAgent: '#bb9af7',
        toolWeb: '#f7768e',
        toolMcp: '#ffc777',
        toolOther: '#737aa2',
        gradeA: '#9ece6a',
        gradeB: '#73daca',
        gradeC: '#e0af68',
        gradeD: '#ff9e64',
        gradeF: '#f7768e',
        agentGeneral: '#7aa2f7',
        agentExplore: '#7dcfff',
        agentPlan: '#bb9af7',
        agentOther: '#737aa2',
    },
};

const BASE_THEMES: readonly BaseTheme[] = [
    TOKYO_NIGHT,
    {
        id: 'catppuccin-mocha',
        label: 'Catppuccin Mocha',
        colors: {
            text: '#cdd6f4',
            dim: '#6c7086',
            accent: '#89b4fa',
            border: '#45475a',
            ok: '#a6e3a1',
            warn: '#f9e2af',
            bad: '#f38ba8',
            info: '#89dceb',
            note: '#cba6f7',
            warning: '#fab387',
            spark: '#89b4fa',
            toolGrep: '#89dceb',
            toolRead: '#89b4fa',
            toolEdit: '#f9e2af',
            toolWrite: '#fab387',
            toolBash: '#a6e3a1',
            toolGlob: '#94e2d5',
            toolAgent: '#cba6f7',
            toolWeb: '#f5c2e7',
            toolMcp: '#f2cdcd',
            toolOther: '#9399b2',
            gradeA: '#a6e3a1',
            gradeB: '#94e2d5',
            gradeC: '#f9e2af',
            gradeD: '#fab387',
            gradeF: '#f38ba8',
            agentGeneral: '#89b4fa',
            agentExplore: '#89dceb',
            agentPlan: '#cba6f7',
            agentOther: '#9399b2',
        },
    },
    {
        id: 'gruvbox-dark',
        label: 'Gruvbox Dark',
        colors: {
            text: '#ebdbb2',
            dim: '#928374',
            accent: '#83a598',
            border: '#504945',
            ok: '#b8bb26',
            warn: '#fabd2f',
            bad: '#fb4934',
            info: '#8ec07c',
            note: '#d3869b',
            warning: '#fe8019',
            spark: '#83a598',
            toolGrep: '#8ec07c',
            toolRead: '#83a598',
            toolEdit: '#fabd2f',
            toolWrite: '#fe8019',
            toolBash: '#b8bb26',
            toolGlob: '#689d6a',
            toolAgent: '#b16286',
            toolWeb: '#d3869b',
            toolMcp: '#d79921',
            toolOther: '#a89984',
            gradeA: '#b8bb26',
            gradeB: '#8ec07c',
            gradeC: '#fabd2f',
            gradeD: '#fe8019',
            gradeF: '#fb4934',
            agentGeneral: '#83a598',
            agentExplore: '#8ec07c',
            agentPlan: '#b16286',
            agentOther: '#a89984',
        },
    },
    {
        id: 'nord',
        label: 'Nord',
        colors: {
            text: '#d8dee9',
            dim: '#616e88',
            accent: '#88c0d0',
            border: '#434c5e',
            ok: '#a3be8c',
            warn: '#ebcb8b',
            bad: '#bf616a',
            info: '#81a1c1',
            note: '#b48ead',
            warning: '#d08770',
            spark: '#88c0d0',
            toolGrep: '#88c0d0',
            toolRead: '#81a1c1',
            toolEdit: '#ebcb8b',
            toolWrite: '#d08770',
            toolBash: '#a3be8c',
            toolGlob: '#8fbcbb',
            toolAgent: '#b48ead',
            toolWeb: '#c88fb0',
            toolMcp: '#d9b36c',
            toolOther: '#7b88a1',
            gradeA: '#a3be8c',
            gradeB: '#8fbcbb',
            gradeC: '#ebcb8b',
            gradeD: '#d08770',
            gradeF: '#bf616a',
            agentGeneral: '#81a1c1',
            agentExplore: '#88c0d0',
            agentPlan: '#b48ead',
            agentOther: '#7b88a1',
        },
    },
    {
        id: 'dracula',
        label: 'Dracula',
        colors: {
            text: '#f8f8f2',
            dim: '#6272a4',
            accent: '#bd93f9',
            border: '#44475a',
            ok: '#50fa7b',
            warn: '#f1fa8c',
            bad: '#ff5555',
            info: '#8be9fd',
            note: '#bd93f9',
            warning: '#ffb86c',
            spark: '#bd93f9',
            toolGrep: '#8be9fd',
            toolRead: '#8aa2ff',
            toolEdit: '#f1fa8c',
            toolWrite: '#ffb86c',
            toolBash: '#50fa7b',
            toolGlob: '#5fe3c0',
            toolAgent: '#bd93f9',
            toolWeb: '#ff79c6',
            toolMcp: '#e6c84f',
            toolOther: '#7f849c',
            gradeA: '#50fa7b',
            gradeB: '#a6f08c',
            gradeC: '#f1fa8c',
            gradeD: '#ffb86c',
            gradeF: '#ff5555',
            agentGeneral: '#8aa2ff',
            agentExplore: '#8be9fd',
            agentPlan: '#bd93f9',
            agentOther: '#7f849c',
        },
    },
    {
        id: 'solarized-light',
        label: 'Solarized Light',
        colors: {
            text: '#657b83',
            dim: '#93a1a1',
            accent: '#268bd2',
            border: '#93a1a1',
            ok: '#859900',
            warn: '#b58900',
            bad: '#dc322f',
            info: '#2aa198',
            note: '#6c71c4',
            warning: '#cb4b16',
            spark: '#268bd2',
            toolGrep: '#2aa198',
            toolRead: '#268bd2',
            toolEdit: '#b58900',
            toolWrite: '#cb4b16',
            toolBash: '#859900',
            toolGlob: '#3aa88a',
            toolAgent: '#6c71c4',
            toolWeb: '#d33682',
            toolMcp: '#a67c00',
            toolOther: '#93a1a1',
            gradeA: '#859900',
            gradeB: '#3aa88a',
            gradeC: '#b58900',
            gradeD: '#cb4b16',
            gradeF: '#dc322f',
            agentGeneral: '#268bd2',
            agentExplore: '#2aa198',
            agentPlan: '#6c71c4',
            agentOther: '#93a1a1',
        },
    },
];

/**
 * Syntax colours come from each theme's own palette: blue, cyan, green,
 * yellow, orange, pink, purple and the comment grey.
 */
function withSyntax(base: BaseTheme): Theme {
    const palette = {
        ...base.colors,
        ...huesFor(base.id, base.colors.text, base.colors.dim),
    };
    return {
        ...base,
        colors: palette,
        syntax: {
            command: palette.toolRead,
            flag: palette.toolGrep,
            string: palette.ok,
            variable: palette.warn,
            number: palette.warning,
            operator: palette.toolWeb,
            keyword: palette.toolAgent,
            comment: palette.dim,
        },
    };
}

export const THEMES: readonly Theme[] = BASE_THEMES.map((base) =>
    withSyntax(base),
);

export const THEME_IDS: readonly string[] = THEMES.map((theme) => theme.id);

export const DEFAULT_THEME_ID = TOKYO_NIGHT.id;

const DEFAULT_THEME = withSyntax(TOKYO_NIGHT);

export function resolveTheme(id: string): Theme {
    const found = THEMES.find((theme) => theme.id === id);
    if (found === undefined) {
        return DEFAULT_THEME;
    }
    return found;
}
