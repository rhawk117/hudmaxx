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

export type SeedName =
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

export type Seed = Readonly<Record<SeedName, string>>;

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
export function mixColors(first: string, second: string): string {
    const parts = CHANNELS.map((start) => {
        const mixed = Math.round(
            (channel(first, start) + channel(second, start)) / MIX_DIVISOR,
        );
        return mixed.toString(HEX_RADIX).padStart(CHANNEL_WIDTH, '0');
    });
    return `#${parts.join('')}`;
}

/** Every named hue for one theme, from its seeds and its text and dim. */
export function huesFor(
    seed: Seed,
    text: string,
    dim: string,
): Readonly<Record<HueName, string>> {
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
