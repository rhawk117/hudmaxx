/**
 * Named hues for the per-tool colours. Each theme seeds twelve hues from its
 * own palette; the other twelve are mixes of two seeds or of a seed with the
 * theme's text or dim colour.
 */

export const HUE_NAMES = [
    'blue',
    'amber',
    'peach',
    'orange',
    'sand',
    'cyan',
    'teal',
    'slate',
    'ice',
    'green',
    'red',
    'lime',
    'indigo',
    'pink',
    'rose',
    'violet',
    'lavender',
    'aqua',
    'purple',
    'mint',
    'olive',
    'fuchsia',
    'tan',
    'gold',
] as const;

export type HueName = (typeof HUE_NAMES)[number];

type SeedName =
    | 'blue'
    | 'cyan'
    | 'teal'
    | 'amber'
    | 'orange'
    | 'green'
    | 'red'
    | 'violet'
    | 'pink'
    | 'fuchsia'
    | 'gold'
    | 'slate';

type Seed = Readonly<Record<SeedName, string>>;

const TOKYO_SEED: Seed = {
    blue: '#7aa2f7',
    cyan: '#7dcfff',
    teal: '#73daca',
    amber: '#e0af68',
    orange: '#ff9e64',
    green: '#9ece6a',
    red: '#f7768e',
    violet: '#bb9af7',
    pink: '#f7a8c8',
    fuchsia: '#ff007c',
    gold: '#ffc777',
    slate: '#737aa2',
};

const SEEDS: Readonly<Partial<Record<string, Seed>>> = {
    'tokyo-night': TOKYO_SEED,
    'catppuccin-mocha': {
        blue: '#89b4fa',
        cyan: '#89dceb',
        teal: '#94e2d5',
        amber: '#f9e2af',
        orange: '#fab387',
        green: '#a6e3a1',
        red: '#f38ba8',
        violet: '#cba6f7',
        pink: '#f5c2e7',
        fuchsia: '#e0b4ef',
        gold: '#f0c674',
        slate: '#9399b2',
    },
    'gruvbox-dark': {
        blue: '#83a598',
        cyan: '#8ec07c',
        teal: '#689d6a',
        amber: '#fabd2f',
        orange: '#fe8019',
        green: '#b8bb26',
        red: '#fb4934',
        violet: '#b16286',
        pink: '#d3869b',
        fuchsia: '#c27491',
        gold: '#d79921',
        slate: '#a89984',
    },
    nord: {
        blue: '#81a1c1',
        cyan: '#88c0d0',
        teal: '#8fbcbb',
        amber: '#ebcb8b',
        orange: '#d08770',
        green: '#a3be8c',
        red: '#bf616a',
        violet: '#b48ead',
        pink: '#c88fb0',
        fuchsia: '#be8faf',
        gold: '#d9b36c',
        slate: '#7b88a1',
    },
    dracula: {
        blue: '#8aa2ff',
        cyan: '#8be9fd',
        teal: '#5fe3c0',
        amber: '#f1fa8c',
        orange: '#ffb86c',
        green: '#50fa7b',
        red: '#ff5555',
        violet: '#bd93f9',
        pink: '#ff79c6',
        fuchsia: '#de86e0',
        gold: '#e6c84f',
        slate: '#7f849c',
    },
    'solarized-light': {
        blue: '#268bd2',
        cyan: '#2aa198',
        teal: '#3aa88a',
        amber: '#b58900',
        orange: '#cb4b16',
        green: '#859900',
        red: '#dc322f',
        violet: '#6c71c4',
        pink: '#d33682',
        fuchsia: '#a054a3',
        gold: '#a67c00',
        slate: '#93a1a1',
    },
};

export const SYNTAX_ROLES = [
    'command',
    'flag',
    'string',
    'variable',
    'number',
    'operator',
    'keyword',
    'comment',
] as const;

export type SyntaxRole = (typeof SYNTAX_ROLES)[number];

/** The colour role of each syntax role; themes and the Bash cells both read it. */
export const SYNTAX_COLOR = {
    command: 'toolRead',
    flag: 'toolGrep',
    string: 'ok',
    variable: 'warn',
    number: 'warning',
    operator: 'toolWeb',
    keyword: 'toolAgent',
    comment: 'dim',
} as const satisfies Record<SyntaxRole, string>;

/** Theme backgrounds, kept so a test can prove no hue disappears into one. */
export const THEME_BACKGROUNDS: Readonly<Record<string, string>> = {
    'tokyo-night': '#1a1b26',
    'catppuccin-mocha': '#1e1e2e',
    'gruvbox-dark': '#282828',
    nord: '#2e3440',
    dracula: '#282a36',
    'solarized-light': '#fdf6e3',
};

const RED_START = 1;
const GREEN_START = 3;
const BLUE_START = 5;
const CHANNELS = [RED_START, GREEN_START, BLUE_START] as const;
const HEX_RADIX = 16;
const CHANNEL_WIDTH = 2;
const MIX_DIVISOR = 2;

function channel(color: string, start: number): number {
    return Number.parseInt(
        color.slice(start, start + CHANNEL_WIDTH),
        HEX_RADIX,
    );
}

/** Even mix of two #rrggbb colours. */
export const SEEDED_THEME_IDS: readonly string[] = Object.keys(SEEDS);

export function mixColors(first: string, second: string): string {
    const parts = CHANNELS.map((start) => {
        const mixed = Math.round(
            (channel(first, start) + channel(second, start)) / MIX_DIVISOR,
        );
        return mixed.toString(HEX_RADIX).padStart(CHANNEL_WIDTH, '0');
    });
    return `#${parts.join('')}`;
}

/** Every named hue for one theme; a theme id with no seed entry throws. */
export function huesFor(
    themeId: string,
    text: string,
    dim: string,
): Readonly<Record<HueName, string>> {
    const seed = SEEDS[themeId];
    if (seed === undefined) {
        throw new Error(`theme ${themeId} has no hue seeds in SEEDS`);
    }
    return {
        blue: seed.blue,
        amber: seed.amber,
        peach: mixColors(seed.orange, seed.pink),
        orange: seed.orange,
        sand: mixColors(seed.amber, text),
        cyan: seed.cyan,
        teal: seed.teal,
        slate: seed.slate,
        ice: mixColors(seed.cyan, text),
        green: seed.green,
        red: seed.red,
        lime: mixColors(seed.green, seed.amber),
        indigo: mixColors(seed.blue, seed.violet),
        pink: seed.pink,
        rose: mixColors(seed.red, seed.pink),
        violet: seed.violet,
        lavender: mixColors(seed.violet, text),
        aqua: mixColors(seed.cyan, seed.teal),
        purple: mixColors(seed.violet, seed.fuchsia),
        mint: mixColors(seed.green, seed.teal),
        olive: mixColors(seed.green, dim),
        fuchsia: seed.fuchsia,
        tan: mixColors(seed.amber, dim),
        gold: seed.gold,
    };
}
