/**
 * Glyph sets: the only place tool and status glyphs live. The Unicode set
 * is plain one-column symbols; the Nerd Font set uses private-use codepoints.
 */
import type { ColorRole } from './themes';

export type GlyphSet = 'unicode' | 'nerd';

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

const BRANCH_GLYPHS: Readonly<Record<GlyphSet, string>> = {
    unicode: '⎇',
    nerd: '\ue0a0',
};

const MCP_PREFIX = 'mcp__';

interface ToolEntry {
    name: string;
    role: ColorRole;
    unicode: string;
    nerd: string;
}

const TOOLS: readonly ToolEntry[] = [
    { name: 'Grep', role: 'toolGrep', unicode: '◎', nerd: '\uf002' },
    { name: 'Read', role: 'toolRead', unicode: '▤', nerd: '\uf02d' },
    { name: 'Edit', role: 'toolEdit', unicode: '✎', nerd: '\uf040' },
    { name: 'Write', role: 'toolWrite', unicode: '✚', nerd: '\uf067' },
    { name: 'Bash', role: 'toolBash', unicode: '▶', nerd: '\uf120' },
    { name: 'Glob', role: 'toolGlob', unicode: '✱', nerd: '\uf07b' },
    { name: 'Agent', role: 'toolAgent', unicode: '◆', nerd: '\uf544' },
    { name: 'WebFetch', role: 'toolWeb', unicode: '↓', nerd: '\uf0ac' },
];

const MCP_GLYPHS: Readonly<Record<GlyphSet, string>> = {
    unicode: '◇',
    nerd: '\uf1e6',
};

const OTHER_GLYPHS: Readonly<Record<GlyphSet, string>> = {
    unicode: '▪',
    nerd: '\uf111',
};

const UNICODE_STATUS: Readonly<Record<Status, string>> = {
    running: '●',
    ok: '✓',
    failed: '✕',
    idle: '○',
    waiting: ELLIPSIS,
};

const NERD_STATUS: Readonly<Record<Status, string>> = {
    running: '\uf110',
    ok: '\uf00c',
    failed: '\uf00d',
    idle: '\uf111',
    waiting: '\uf017',
};

export const UNICODE_GLYPHS: readonly string[] = [
    ...TOOLS.map((entry) => entry.unicode),
    MCP_GLYPHS.unicode,
    OTHER_GLYPHS.unicode,
    ...Object.values(UNICODE_STATUS),
];

export function toolGlyph(tool: string, set: GlyphSet): ToolGlyph {
    const known = TOOLS.find((entry) => entry.name === tool);
    if (known !== undefined) {
        return { glyph: known[set], role: known.role };
    }
    if (tool.startsWith(MCP_PREFIX)) {
        return { glyph: MCP_GLYPHS[set], role: 'toolMcp' };
    }
    return { glyph: OTHER_GLYPHS[set], role: 'toolOther' };
}

export function branchGlyph(set: GlyphSet): string {
    return BRANCH_GLYPHS[set];
}

export function statusGlyph(status: Status, set: GlyphSet): string {
    const glyphs = set === 'nerd' ? NERD_STATUS : UNICODE_STATUS;
    return glyphs[status];
}
