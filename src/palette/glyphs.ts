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
    sparkle: '✦',
    dash: '—',
    rail: '▏',
    open: '▾',
    folded: '▸',
    foldRule: '┄',
} as const;

export type Mark = keyof typeof MARKS;

export const GAUGE_GLYPHS = {
    filled: '█',
    empty: '░',
} as const;

export const TAPE_GLYPHS = {
    filled: '━',
    empty: '╌',
    marker: '╏',
} as const;

export const TREE_GLYPHS = {
    tee: '├─ ',
    corner: '╰─ ',
    pipe: '│  ',
} as const;

export const AGENT_BAR = '▍';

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

interface ToolEntry {
    tools: readonly string[];
    icon: string;
    nerd: string;
    plain: string;
    role: ColorRole;
}

type EntryRow = readonly [
    tools: string,
    icon: string,
    nerd: string,
    plain: string,
    role: ColorRole,
];

const ENTRY_ROWS: readonly EntryRow[] = [
    ['Read', 'md-eye_outline', '\u{F06D0}', '≡', 'blue'],
    ['Edit', 'md-pencil_outline', '\u{F0CB6}', '✎', 'amber'],
    ['MultiEdit', 'md-pencil_box_multiple_outline', '\u{F1145}', '✎', 'peach'],
    ['Write', 'md-file_plus_outline', '\u{F0EED}', '✚', 'orange'],
    ['NotebookEdit', 'md-notebook_edit_outline', '\u{F14E9}', '✐', 'sand'],
    ['Grep', 'md-file_search_outline', '\u{F0C7D}', '⌕', 'cyan'],
    ['Glob', 'md-folder_search_outline', '\u{F0969}', '✱', 'teal'],
    ['ToolSearch', 'md-magnify', '\u{F0349}', '⌕', 'slate'],
    ['LSP', 'md-code_braces', '\u{F0169}', '◈', 'ice'],
    ['Bash', 'bash-prompt', '>_', '>_', 'green'],
    ['BashOutput', 'md-console_line', '\u{F07B7}', '▷', 'green'],
    ['KillShell', 'md-close_octagon_outline', '\u{F015D}', '⊗', 'red'],
    ['REPL', 'md-lambda', '\u{F0627}', 'λ', 'lime'],
    ['Poll', 'md-timer_sand', '\u{F051F}', '◔', 'indigo'],
    ['WebFetch', 'md-link_variant', '\u{F0339}', '↓', 'pink'],
    ['WebSearch', 'md-earth', '\u{F01E7}', '◍', 'rose'],
    ['Agent', 'md-robot_industrial_outline', '\u{F1A1A}', '◆', 'violet'],
    ['SendMessage', 'md-send_outline', '\u{F1165}', '➤', 'lavender'],
    ['TaskOutput', 'md-inbox_arrow_down_outline', '\u{F1270}', '⇣', 'aqua'],
    ['TaskStop', 'md-stop_circle_outline', '\u{F0667}', '■', 'rose'],
    ['Workflow', 'oct-workflow', '\u{F52E}', '⋔', 'purple'],
    [
        'TodoWrite TaskCreate TaskUpdate TaskList TaskGet',
        'md-format_list_checks',
        '\u{F0756}',
        '☑',
        'mint',
    ],
    ['EnterPlanMode ExitPlanMode', 'md-map_outline', '\u{F0982}', '⚑', 'olive'],
    ['Skill', 'md-auto_fix', '\u{F0068}', '✦', 'fuchsia'],
    ['SlashCommand', 'md-slash_forward_box', '\u{F0FE0}', '/', 'tan'],
    [
        'ListMcpResources ReadMcpResource',
        'md-database_outline',
        '\u{F1632}',
        '▤',
        'sand',
    ],
    ['Monitor', 'md-pulse', '\u{F0430}', '∿', 'aqua'],
    [
        'CronCreate CronDelete CronList ScheduleWakeup',
        'md-calendar_clock_outline',
        '\u{F16E1}',
        '◷',
        'indigo',
    ],
    [
        'EnterWorktree ExitWorktree',
        'md-source_branch',
        '\u{F062C}',
        '⎇',
        'green',
    ],
    ['Artifact', 'md-palette_outline', '\u{F0E0C}', '▣', 'rose'],
    ['ReportFindings', 'md-flag_checkered', '\u{F023C}', '⚐', 'tan'],
    ['AskUserQuestion', 'question-mark', '?', '?', 'peach'],
];

const TOOL_ENTRIES: readonly ToolEntry[] = ENTRY_ROWS.map(
    ([tools, icon, nerd, plain, role]) => ({
        tools: tools.split(' '),
        icon,
        nerd,
        plain,
        role,
    }),
);

const MCP_ENTRY = {
    icon: 'md-puzzle_outline',
    nerd: '\u{F0A66}',
    plain: '◇',
    role: 'gold',
} as const satisfies Omit<ToolEntry, 'tools'>;

const OTHER_ENTRY = {
    icon: 'md-wrench_outline',
    nerd: '\u{F0BE0}',
    plain: '▪',
    role: 'dim',
} as const satisfies Omit<ToolEntry, 'tools'>;

const TOOL_ENTRY_BY_NAME: ReadonlyMap<string, ToolEntry> = new Map(
    TOOL_ENTRIES.flatMap((entry) =>
        entry.tools.map((tool): [string, ToolEntry] => [tool, entry]),
    ),
);

export interface GlyphTable {
    tools: ReadonlyMap<string, string>;
    mcp: string;
    other: string;
    branch: string;
    thought: string;
    status: Readonly<Record<Status, string>>;
}

function toolMap(pick: 'nerd' | 'plain'): ReadonlyMap<string, string> {
    return new Map(
        [...TOOL_ENTRY_BY_NAME].map(([tool, entry]) => [tool, entry[pick]]),
    );
}

const UNICODE: GlyphTable = {
    tools: toolMap('plain'),
    mcp: MCP_ENTRY.plain,
    other: OTHER_ENTRY.plain,
    branch: '⎇',
    thought: '∴',
    status: {
        running: '●',
        ok: '✓',
        failed: '✕',
        idle: '○',
        waiting: ELLIPSIS,
    },
};

const NERD: GlyphTable = {
    tools: toolMap('nerd'),
    mcp: MCP_ENTRY.nerd,
    other: OTHER_ENTRY.nerd,
    branch: '\u{F418}',
    thought: '\u{F09D1}',
    status: {
        running: '\u{F0765}',
        ok: '\u{F012C}',
        failed: '\u{F0156}',
        idle: '\u{F0766}',
        waiting: '\u{F0150}',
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
    UNICODE.thought,
    ...Object.values(UNICODE.status),
];

export function toolGlyph(tool: string, set: GlyphSet): ToolGlyph {
    const table: GlyphTable = GLYPH_SETS[set];
    const glyph = table.tools.get(tool);
    const entry = TOOL_ENTRY_BY_NAME.get(tool);
    if (glyph !== undefined && entry !== undefined) {
        return { glyph, role: entry.role };
    }
    if (tool.startsWith(MCP_PREFIX)) {
        return { glyph: table.mcp, role: MCP_ENTRY.role };
    }
    return { glyph: table.other, role: OTHER_ENTRY.role };
}

export function thoughtGlyph(set: GlyphSet): string {
    return GLYPH_SETS[set].thought;
}

export function branchGlyph(set: GlyphSet): string {
    return GLYPH_SETS[set].branch;
}

export function statusGlyph(status: Status, set: GlyphSet): string {
    return GLYPH_SETS[set].status[status];
}

const STATUS_ROLES: Readonly<Record<Status, ColorRole>> = {
    running: 'warn',
    ok: 'ok',
    failed: 'bad',
    idle: 'dim',
    waiting: 'warn',
};

/** The colour role a status mark is painted in, the same on every surface. */
export function statusRole(status: Status): ColorRole {
    return STATUS_ROLES[status];
}
