/**
 * Tool tree at 80, 110, 144 and 200 columns: exact line widths, the title and
 * span in the border, rails, error rows, the Agent row with its nested calls,
 * the twinkle for a running call and the narrow-width drops.
 */
import { describe, expect, test } from 'claude-code/testing';

import type { Cell } from '../src/render/layout';
import { statusGlyph } from '../src/palette/glyphs';
import { stripControl } from '../src/render/clean';
import { displayWidth } from '../src/render/width';
import { SYNTAX_COLOR } from '../src/palette/themes';
import { toolTreeRows } from '../src/surfaces/tool_tree';
import type { ToolTreeInput, TreeCall } from '../src/surfaces/tool_tree';

const WIDTHS = [80, 110, 144, 200];

function call(over: Partial<TreeCall>): TreeCall {
    return {
        tool: 'Grep',
        target: '"expiresAt" src/**',
        state: 'ok',
        result: '12 hits',
        durationMs: 38,
        elapsedMs: 0,
        error: null,
        agent: null,
        ...over,
    };
}

const SCOUT = call({
    tool: 'Agent',
    state: 'running',
    elapsedMs: 24_000,
    agent: {
        name: 'review:code-scout',
        type: 'explore',
        model: 'claude-haiku-4-5',
        contextPercent: 31,
        description: 'find refresh() callers',
        calls: [
            call({ tool: 'Glob', target: 'src/**/*.ts', result: '48 files' }),
            call({ target: '"refresh("', result: '5 hits', durationMs: 9 }),
        ],
    },
});

const FAILED = call({
    tool: 'Bash',
    target: 'bun test cache',
    state: 'failed',
    result: 'exit 1',
    durationMs: 2100,
    error: 'expected 180 to equal 3612 · tests/ttl.test.ts:41\nsecond line',
});

const RUNNING = call({
    tool: 'Bash',
    target: 'bun test cache',
    state: 'running',
    elapsedMs: 1400,
});

function input(
    calls: TreeCall[],
    over: Partial<ToolTreeInput> = {},
): ToolTreeInput {
    return {
        calls,
        glyphs: 'unicode',
        frame: 0,
        fromMs: 3000,
        toMs: 42_000,
        ...over,
    };
}

function lines(rows: Cell[][]): string[] {
    return rows.map((row) => row.map((entry) => entry.text).join(''));
}

const ALL = [
    call({ tool: 'Skill', target: 'release:preflight' }),
    SCOUT,
    FAILED,
    RUNNING,
];

const PIPELINE = 'git log --oneline | grep "fix" > out.txt';

function afterName(row: Cell[], name: string): string {
    const text = row.map((entry) => entry.text).join('');
    return text.slice(text.indexOf(name) + name.length);
}

describe('a Bash target in the tree', () => {
    test('is coloured by the bash lexer', () => {
        const rows = toolTreeRows(
            input([call({ tool: 'Bash', target: PIPELINE })]),
            144,
        );
        const cells = rows[1] ?? [];
        const roleOf = (text: string) =>
            cells.find((entry) => entry.text === text)?.role;
        expect(roleOf('git')).toBe(SYNTAX_COLOR.command);
        expect(roleOf('--oneline')).toBe(SYNTAX_COLOR.flag);
        expect(roleOf('"fix"')).toBe(SYNTAX_COLOR.string);
    });

    test('reads exactly like the uncoloured row at every width', () => {
        for (const width of [40, 60, 80, 144]) {
            const bash = toolTreeRows(
                input([call({ tool: 'Bash', target: PIPELINE })]),
                width,
            );
            const plain = toolTreeRows(
                input([call({ tool: 'Grep', target: PIPELINE })]),
                width,
            );
            expect(afterName(bash[1] ?? [], 'Bash')).toBe(
                afterName(plain[1] ?? [], 'Grep'),
            );
            expect(displayWidth(lines(bash)[1] ?? '')).toBe(width);
        }
    });

    test('keeps the colours of what remains when cut', () => {
        const rows = toolTreeRows(
            input([call({ tool: 'Bash', target: PIPELINE })]),
            40,
        );
        const cells = rows[1] ?? [];
        expect(lines(rows)[1]).toContain('…');
        expect(cells.find((entry) => entry.text === 'git')?.role).toBe(
            SYNTAX_COLOR.command,
        );
    });
});

describe('toolTreeRows', () => {
    test('every line is exactly the width at 80, 110, 144 and 200', () => {
        for (const width of WIDTHS) {
            for (const text of lines(toolTreeRows(input(ALL), width))) {
                expect(displayWidth(text)).toBe(width);
            }
        }
    });

    test('the top border has the counts and the span', () => {
        const [top] = lines(toolTreeRows(input(ALL), 110));
        expect(top).toContain('6 calls · 1 failed');
        expect(top).toContain('0:03 to 0:42');
        expect(top?.startsWith('┌─ ')).toBe(true);
        expect(top?.endsWith(' ─┐')).toBe(true);
    });

    test('one call reads "1 call" with no failed part', () => {
        const [top] = lines(toolTreeRows(input([call({})]), 80));
        expect(top).toContain('1 call ');
        expect(top).not.toContain('failed');
    });

    test('calls sit on a rail and the last one closes it', () => {
        const rows = lines(toolTreeRows(input(ALL), 144));
        expect(rows[1]).toContain('├─ ');
        expect(rows.at(-2)).toContain('╰─ ');
        expect(rows.at(-2)).toContain('running 1.4s');
        expect(rows[1]).toContain('✓');
    });

    test('a failed call hangs its first error line under it', () => {
        const rows = lines(toolTreeRows(input(ALL), 144));
        const at = rows.findIndex((row) => row.includes('exit 1'));
        expect(rows[at]).toContain('✕');
        expect(rows[at + 1]).toContain('│  ╰─ expected 180 to equal 3612');
        expect(rows.join('\n')).not.toContain('second line');
    });

    test('an Agent row shows face, bar, name and description with its calls one level in', () => {
        const rows = lines(toolTreeRows(input(ALL), 144));
        const at = rows.findIndex((row) => row.includes('Agent'));
        expect(rows[at]).toContain(
            '▍review:code-scout · find refresh() callers',
        );
        expect(rows[at]).toContain('running 24.0s');
        expect(rows[at + 1]).toContain('│  ├─ ');
        expect(rows[at + 1]).toContain('Glob');
        expect(rows[at + 2]).toContain('│  ╰─ ');
    });

    test('a running call shows the twinkle for the frame in its icon place', () => {
        const first = lines(toolTreeRows(input([RUNNING], { frame: 0 }), 110));
        const second = lines(toolTreeRows(input([RUNNING], { frame: 1 }), 110));
        expect(first[1]).toContain('╰─ ✦ ');
        expect(second[1]).toContain('╰─ ✧ ');
    });

    test('narrow widths drop the result column before cutting targets', () => {
        const long = call({
            target: 'src/very/long/path/to/some/deep/file.ts',
        });
        const wide = lines(toolTreeRows(input([long]), 80));
        const narrow = lines(toolTreeRows(input([long]), 40));
        expect(wide[1]).toContain('12 hits');
        expect(narrow[1]).not.toContain('12 hits');
        expect(narrow[1]).toContain('✓');
        expect(narrow[1]).toContain('…');
        for (const text of narrow) {
            expect(displayWidth(text)).toBe(40);
        }
    });

    test('a hyphenated path cut by an ellipsis stays one full-width line', () => {
        const dir =
            '/tmp/claude-1000/-home-rhawk-projects-personal-cc-marketplace-hudmaxx/11f47914-0d13-4ba0-92c4-70222e744142/scratchpad';
        const target = `${dir}${dir}/live/notes.txt`;
        const read = call({
            tool: 'Read',
            target,
            result: '1 hello (2 lines)',
        });
        for (const glyphs of ['unicode', 'nerd'] as const) {
            for (const width of WIDTHS) {
                const rows = toolTreeRows(input([read], { glyphs }), width);
                expect(rows).toHaveLength(3);
                const row = rows[1] ?? [];
                const text = lines(rows)[1] ?? '';
                expect(displayWidth(text)).toBe(width);
                expect(text).toContain('…');
                expect(row.some((entry) => entry.text === '…')).toBe(true);
                expect(statusGlyph('ok', glyphs)).not.toBe('');
                expect(text).toContain(statusGlyph('ok', glyphs));
            }
        }
    });

    test('a tab in a result is measured as the engine draws it', () => {
        const bash = call({
            tool: 'Bash',
            target: 'ls -la',
            result: 'total 88 (7 lines)',
        });
        const read = call({
            tool: 'Read',
            target: '/tmp/claude-1000/-home-rhawk-projects-personal-cc-marketplace-hudmaxx/11f47914-0d13-4ba0-92c4-70222e744142/scratchpad/live/tools-classic/notes.txt',
            result: '1\thello from notes (2 lines)',
        });
        for (const width of WIDTHS) {
            const rows = toolTreeRows(
                input([bash, read], { glyphs: 'nerd' }),
                width,
            );
            for (const row of rows) {
                const drawn = row
                    .map((entry) => stripControl(entry.text))
                    .join('');
                expect(displayWidth(drawn)).toBe(width);
            }
        }
    });

    test('an empty run draws nothing', () => {
        expect(toolTreeRows(input([]), 80)).toEqual([]);
    });
});
