/**
 * Glyph sets: every tool maps to its icon and hue in both sets, a glyph column
 * is two cells, and the registry names both sets.
 */
import { describe, expect, test } from 'claude-code/testing';
import {
    AGENT_BAR,
    GLYPH_SETS,
    MARKS,
    TAPE_GLYPHS,
    TREE_GLYPHS,
    UNICODE_GLYPHS,
    branchGlyph,
    isGlyphSet,
    statusGlyph,
    thoughtGlyph,
    toolGlyph,
} from '../src/palette/glyphs';
import { displayWidth } from '../src/render/width';

const NERD_OTHER = '\u{F0BE0}';
const PLAIN_OTHER = '▪';
const NERD_MCP = '\u{F0A66}';

const NAMED_TOOLS: ReadonlyArray<readonly [string, string, string, string]> = [
    ['Bash', '>_', '>_', 'green'],
    ['AskUserQuestion', '?', '?', 'peach'],
    ['Read', '\u{F06D0}', '≡', 'blue'],
    ['Edit', '\u{F0CB6}', '✎', 'amber'],
    ['MultiEdit', '\u{F1145}', '✎', 'peach'],
    ['Write', '\u{F0EED}', '✚', 'orange'],
    ['NotebookEdit', '\u{F14E9}', '✐', 'sand'],
    ['Grep', '\u{F0C7D}', '⌕', 'cyan'],
    ['Glob', '\u{F0969}', '✱', 'teal'],
    ['ToolSearch', '\u{F0349}', '⌕', 'slate'],
    ['LSP', '\u{F0169}', '◈', 'ice'],
    ['BashOutput', '\u{F07B7}', '▷', 'green'],
    ['KillShell', '\u{F015D}', '⊗', 'red'],
    ['REPL', '\u{F0627}', 'λ', 'lime'],
    ['Poll', '\u{F051F}', '◔', 'indigo'],
    ['WebFetch', '\u{F0339}', '↓', 'pink'],
    ['WebSearch', '\u{F01E7}', '◍', 'rose'],
    ['Agent', '\u{F1A1A}', '◆', 'violet'],
    ['SendMessage', '\u{F1165}', '➤', 'lavender'],
    ['TaskOutput', '\u{F1270}', '⇣', 'aqua'],
    ['TaskStop', '\u{F0667}', '■', 'rose'],
    ['Workflow', '\u{F52E}', '⋔', 'purple'],
    ['TodoWrite', '\u{F0756}', '☑', 'mint'],
    ['TaskCreate', '\u{F0756}', '☑', 'mint'],
    ['TaskUpdate', '\u{F0756}', '☑', 'mint'],
    ['TaskList', '\u{F0756}', '☑', 'mint'],
    ['TaskGet', '\u{F0756}', '☑', 'mint'],
    ['EnterPlanMode', '\u{F0982}', '⚑', 'olive'],
    ['ExitPlanMode', '\u{F0982}', '⚑', 'olive'],
    ['Skill', '\u{F0068}', '✦', 'fuchsia'],
    ['SlashCommand', '\u{F0FE0}', '/', 'tan'],
    ['ListMcpResources', '\u{F1632}', '▤', 'sand'],
    ['ReadMcpResource', '\u{F1632}', '▤', 'sand'],
    ['Monitor', '\u{F0430}', '∿', 'aqua'],
    ['CronCreate', '\u{F16E1}', '◷', 'indigo'],
    ['CronDelete', '\u{F16E1}', '◷', 'indigo'],
    ['CronList', '\u{F16E1}', '◷', 'indigo'],
    ['ScheduleWakeup', '\u{F16E1}', '◷', 'indigo'],
    ['EnterWorktree', '\u{F062C}', '⎇', 'green'],
    ['ExitWorktree', '\u{F062C}', '⎇', 'green'],
    ['Artifact', '\u{F0E0C}', '▣', 'rose'],
    ['ReportFindings', '\u{F023C}', '⚐', 'tan'],
];

describe('toolGlyph', () => {
    test('gives every named tool its Nerd icon and hue', () => {
        for (const [tool, nerd, , role] of NAMED_TOOLS) {
            expect(toolGlyph(tool, 'nerd')).toEqual({ glyph: nerd, role });
        }
    });

    test('gives every named tool its plain fallback and the same hue', () => {
        for (const [tool, , plain, role] of NAMED_TOOLS) {
            expect(toolGlyph(tool, 'unicode')).toEqual({ glyph: plain, role });
        }
    });

    test('gives any mcp__ name the puzzle icon in gold', () => {
        expect(toolGlyph('mcp__srv__run', 'nerd')).toEqual({
            glyph: NERD_MCP,
            role: 'gold',
        });
        expect(toolGlyph('mcp__srv__run', 'unicode')).toEqual({
            glyph: '◇',
            role: 'gold',
        });
    });

    test('gives any other name the wrench in dim', () => {
        expect(toolGlyph('Mystery', 'nerd')).toEqual({
            glyph: NERD_OTHER,
            role: 'dim',
        });
        expect(toolGlyph('Mystery', 'unicode')).toEqual({
            glyph: PLAIN_OTHER,
            role: 'dim',
        });
    });

    test('gives no built-in tool the other glyph in either set', () => {
        for (const [tool] of NAMED_TOOLS) {
            expect(toolGlyph(tool, 'nerd').glyph).not.toBe(NERD_OTHER);
            expect(toolGlyph(tool, 'unicode').glyph).not.toBe(PLAIN_OTHER);
        }
    });

    test('lets the Task tools share one icon, and the Cron tools another', () => {
        expect(toolGlyph('TaskGet', 'nerd')).toEqual(
            toolGlyph('TodoWrite', 'nerd'),
        );
        expect(toolGlyph('CronList', 'nerd')).toEqual(
            toolGlyph('ScheduleWakeup', 'nerd'),
        );
        expect(toolGlyph('ExitPlanMode', 'nerd')).toEqual(
            toolGlyph('EnterPlanMode', 'nerd'),
        );
    });
});

function columnWidth(tool: string, set: 'nerd' | 'unicode'): number {
    return displayWidth(`${toolGlyph(tool, set).glyph} `);
}

describe('glyph column', () => {
    test('fills two cells in both sets with the icon and a space', () => {
        for (const [tool] of NAMED_TOOLS) {
            if (tool !== 'Bash') {
                expect(columnWidth(tool, 'nerd')).toBe(2);
                expect(columnWidth(tool, 'unicode')).toBe(2);
            }
        }
    });

    test('has Bash fill both cells itself with >_', () => {
        expect(toolGlyph('Bash', 'nerd').glyph).toBe('>_');
        expect(toolGlyph('Bash', 'unicode').glyph).toBe('>_');
        expect(displayWidth('>_')).toBe(2);
    });

    test('measures the other and MCP icons as one cell', () => {
        expect(displayWidth(NERD_OTHER)).toBe(1);
        expect(displayWidth(NERD_MCP)).toBe(1);
    });
});

describe('named marks', () => {
    test('reaches the thought and git-branch marks by name in both sets', () => {
        expect(thoughtGlyph('nerd')).toBe('\u{F09D1}');
        expect(thoughtGlyph('unicode')).toBe('∴');
        expect(branchGlyph('nerd')).toBe('\u{F418}');
        expect(branchGlyph('unicode')).toBe('⎇');
    });

    test('measures each of them as one cell', () => {
        for (const set of ['nerd', 'unicode'] as const) {
            expect(displayWidth(thoughtGlyph(set))).toBe(1);
            expect(displayWidth(branchGlyph(set))).toBe(1);
        }
    });
});

describe('statusGlyph', () => {
    test('returns a glyph for every status in both sets', () => {
        for (const status of [
            'running',
            'ok',
            'failed',
            'idle',
            'waiting',
        ] as const) {
            expect(statusGlyph(status, 'unicode').length).toBeGreaterThan(0);
            expect(statusGlyph(status, 'nerd').length).toBeGreaterThan(0);
        }
    });
});

describe('the status marks the tree and footer draw', () => {
    test('ok, failed and running are one cell wide in both sets', () => {
        for (const set of ['nerd', 'unicode'] as const) {
            for (const status of ['ok', 'failed', 'running'] as const) {
                const glyph = statusGlyph(status, set);
                expect(glyph).not.toBe('');
                expect(displayWidth(glyph)).toBe(1);
            }
        }
    });
});

describe('failed and nesting marks', () => {
    test('failed status is the cross mark of the target look', () => {
        expect(statusGlyph('failed', 'unicode')).toBe('✕');
    });

    test('MARKS holds the times and elbow marks', () => {
        expect(MARKS.times).toBe('×');
        expect(MARKS.elbow).toBe('└');
    });

    test('MARKS holds the band turn and running marks', () => {
        expect(MARKS.turn).toBe('▸');
        expect(MARKS.running).toBe('◐');
    });

    test('MARKS holds the interrupted mark', () => {
        expect(MARKS.interrupted).toBe('⊘');
    });
});

describe('unicode set', () => {
    test('every glyph fits the two-cell column', () => {
        for (const glyph of UNICODE_GLYPHS) {
            expect(displayWidth(glyph)).toBeLessThanOrEqual(2);
            expect(displayWidth(glyph)).toBeGreaterThan(0);
        }
    });
});

describe('MARKS', () => {
    test('every mark measures one column', () => {
        for (const mark of Object.values(MARKS)) {
            expect(displayWidth(mark)).toBe(1);
        }
    });
});

describe('isGlyphSet', () => {
    test('accepts the names in the registry', () => {
        expect(isGlyphSet('nerd')).toBe(true);
        expect(isGlyphSet('unicode')).toBe(true);
    });

    test('rejects other strings, inherited keys and non-strings', () => {
        expect(isGlyphSet('emoji')).toBe(false);
        expect(isGlyphSet('toString')).toBe(false);
        expect(isGlyphSet('')).toBe(false);
        expect(isGlyphSet(null)).toBe(false);
        expect(isGlyphSet(1)).toBe(false);
    });
});

describe('TAPE_GLYPHS', () => {
    test('holds the filled, empty and tick glyphs of the thin tape', () => {
        expect(TAPE_GLYPHS).toEqual({ filled: '━', empty: '╌', marker: '╏' });
    });
});

describe('TREE_GLYPHS and AGENT_BAR', () => {
    test('the tree rail holds tee, corner and pipe', () => {
        expect(TREE_GLYPHS).toEqual({
            tee: '├─ ',
            corner: '╰─ ',
            pipe: '│  ',
        });
    });

    test('the agent bar is the left three-quarter block', () => {
        expect(AGENT_BAR).toBe('▍');
    });
});

describe('GLYPH_SETS', () => {
    test('holds exactly the sets the manifest options name', () => {
        expect(Object.keys(GLYPH_SETS).sort()).toEqual(['nerd', 'unicode']);
    });
});
