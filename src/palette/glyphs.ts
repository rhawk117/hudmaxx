/**
 * Glyph sets: the only place tool and status glyphs live. The Unicode set
 * is plain one-column symbols; the Nerd Font set uses private-use codepoints.
 */
import type { ColorRole } from './themes';

export interface ToolGlyph {
    glyph: string;
    role: ColorRole;
}

export type Status = 'running' | 'ok' | 'failed' | 'idle' | 'waiting';

export const ELLIPSIS = '…';

export const BOX = {
    rule: '─',
    topLeft: '┌',
    topRight: '┐',
    bottomLeft: '└',
    bottomRight: '┘',
} as const;

export const MARKS = {
    ahead: '↑',
    behind: '↓',
    dirty: '*',
    changed: '~',
    untracked: '+',
    dot: '·',
    bar: '│',
    star: '★',
    approx: '≈',
    arrow: '→',
    times: '×',
    elbow: '└',
    cache: '◇',
    turn: '▸',
    running: '◐',
    interrupted: '⊘',
} as const;

export type Mark = keyof typeof MARKS;

export const GAUGE_GLYPHS = {
    filled: '█',
    empty: '░',
} as const;

export const SPARK_BLOCKS: readonly string[] = [
    '▁',
    '▂',
    '▃',
    '▄',
    '▅',
    '▆',
    '▇',
    '█',
];

const MCP_PREFIX = 'mcp__';

const TOOL_ROLES: ReadonlyMap<string, ColorRole> = new Map([
    ['Grep', 'toolGrep'],
    ['Read', 'toolRead'],
    ['Edit', 'toolEdit'],
    ['Write', 'toolWrite'],
    ['Bash', 'toolBash'],
    ['Glob', 'toolGlob'],
    ['Agent', 'toolAgent'],
    ['WebFetch', 'toolWeb'],
]);

export interface GlyphTable {
    tools: ReadonlyMap<string, string>;
    mcp: string;
    other: string;
    branch: string;
    status: Readonly<Record<Status, string>>;
}

const UNICODE: GlyphTable = {
    tools: new Map([
        ['Grep', '◎'],
        ['Read', '▤'],
        ['Edit', '✎'],
        ['Write', '✚'],
        ['Bash', '▶'],
        ['Glob', '✱'],
        ['Agent', '◆'],
        ['WebFetch', '↓'],
    ]),
    mcp: '◇',
    other: '▪',
    branch: '⎇',
    status: {
        running: '●',
        ok: '✓',
        failed: '✕',
        idle: '○',
        waiting: ELLIPSIS,
    },
};

const NERD: GlyphTable = {
    tools: new Map([
        ['Grep', '\uf002'],
        ['Read', '\uf02d'],
        ['Edit', '\uf040'],
        ['Write', '\uf067'],
        ['Bash', '\uf120'],
        ['Glob', '\uf07b'],
        ['Agent', '\uf544'],
        ['WebFetch', '\uf0ac'],
    ]),
    mcp: '\uf1e6',
    other: '\uf111',
    branch: '\ue0a0',
    status: {
        running: '\uf110',
        ok: '\uf00c',
        failed: '\uf00d',
        idle: '\uf111',
        waiting: '\uf017',
    },
};

export const GLYPH_SETS = {
    unicode: UNICODE,
    nerd: NERD,
} as const satisfies Record<string, GlyphTable>;

export type GlyphSet = keyof typeof GLYPH_SETS;

export function isGlyphSet(value: unknown): value is GlyphSet {
    return typeof value === 'string' && Object.hasOwn(GLYPH_SETS, value);
}

export const UNICODE_GLYPHS: readonly string[] = [
    ...UNICODE.tools.values(),
    UNICODE.mcp,
    UNICODE.other,
    ...Object.values(UNICODE.status),
];

export function toolGlyph(tool: string, set: GlyphSet): ToolGlyph {
    const table: GlyphTable = GLYPH_SETS[set];
    const role = TOOL_ROLES.get(tool);
    const glyph = table.tools.get(tool);
    if (role !== undefined && glyph !== undefined) {
        return { glyph, role };
    }
    if (tool.startsWith(MCP_PREFIX)) {
        return { glyph: table.mcp, role: 'toolMcp' };
    }
    return { glyph: table.other, role: 'toolOther' };
}

export function branchGlyph(set: GlyphSet): string {
    return GLYPH_SETS[set].branch;
}

export function statusGlyph(status: Status, set: GlyphSet): string {
    return GLYPH_SETS[set].status[status];
}
