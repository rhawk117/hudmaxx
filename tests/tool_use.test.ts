// oxlint-disable max-lines -- one suite per surface; a split needs a new test file outside this task
/**
 * Tool use surface: toolUseCells by hand, then the site mounted through the
 * kit in the expanded and the compact view.
 */
import { describe, expect, test } from 'claude-code/testing';

import { statusGlyph, toolGlyph } from '../src/palette/glyphs';
import { SYNTAX_ROLES, THEME_IDS, resolveTheme } from '../src/palette/themes';
import { displayWidth } from '../src/render/width';
import { standaloneCells, toolUseCells } from '../src/surfaces/tool_use';
import type { StandaloneView } from '../src/surfaces/tool_use';
import { SYNTAX_COLOR } from '../src/palette/themes';
import { bashCells } from '../src/render/bash_cells';

const BASE = {
    tool: 'Read',
    // eslint-disable-next-line @typescript-eslint/naming-convention -- file_path is the Read tool's field name
    input: { file_path: 'src/a.ts' },
    isRunning: false,
    isErrored: false,
    isInterrupted: false,
};

describe('toolUseCells', () => {
    test('glyph and name in the tool colour, then target and ok mark', () => {
        const cells = toolUseCells(BASE, 'unicode');
        const read = toolGlyph('Read', 'unicode');
        expect(cells.map((cell) => cell.text)).toEqual([
            read.glyph,
            'Read',
            'src/a.ts',
            statusGlyph('ok', 'unicode'),
        ]);
        expect(cells[0]?.role).toBe(read.role);
        expect(cells[1]?.role).toBe(read.role);
        expect(cells[3]?.role).toBe('ok');
    });

    test('a failed call shows the failed mark in the bad colour', () => {
        const cells = toolUseCells({ ...BASE, isErrored: true }, 'unicode');
        expect(cells.at(-1)).toMatchObject({
            text: statusGlyph('failed', 'unicode'),
            role: 'bad',
        });
    });

    test('an interrupted call shows the interrupted mark', () => {
        const cells = toolUseCells(
            { ...BASE, isErrored: true, isInterrupted: true },
            'unicode',
        );
        expect(cells.at(-1)).toMatchObject({ text: '⊘', role: 'warn' });
    });

    test('a running call shows the running mark', () => {
        const cells = toolUseCells({ ...BASE, isRunning: true }, 'unicode');
        expect(cells.at(-1)).toMatchObject({
            text: statusGlyph('running', 'unicode'),
            role: 'warn',
        });
    });

    test('a tool with no glyph of its own gets the fallback in dim', () => {
        const cells = toolUseCells(
            { ...BASE, tool: 'NoSuchTool', input: {} },
            'unicode',
        );
        expect(cells[0]).toMatchObject({ text: '▪', role: 'dim' });
        expect(cells.map((cell) => cell.text)).toEqual([
            '▪',
            'NoSuchTool',
            statusGlyph('ok', 'unicode'),
        ]);
    });

    test('REPL has its own glyph and hue from the registry', () => {
        const repl = toolGlyph('REPL', 'unicode');
        const cells = toolUseCells(
            { ...BASE, tool: 'REPL', input: {} },
            'unicode',
        );
        expect(repl.glyph).not.toBe('▪');
        expect(cells[0]).toMatchObject({ text: repl.glyph, role: repl.role });
        expect(cells[1]).toMatchObject({ text: 'REPL', role: repl.role });
    });
});

const WIDTHS = [80, 110, 144, 200];
const LONG = 'x'.repeat(300);

function view(over: Partial<StandaloneView>): StandaloneView {
    return {
        props: { ...BASE, tool: 'Bash', input: { command: LONG } },
        glyphs: 'unicode',
        frame: 0,
        loadFrame: null,
        agent: null,
        ...over,
    };
}

function texts(cells: ReadonlyArray<{ text: string }>): string[] {
    return cells.map((cell) => cell.text);
}

describe('standaloneCells', () => {
    test('a finished Bash row is icon, name, target, tick', () => {
        const cells = standaloneCells(
            view({
                props: { ...BASE, tool: 'Bash', input: { command: 'ls' } },
            }),
            120,
        );
        expect(texts(cells)).toEqual(['>_', 'Bash', 'ls', '✓']);
        expect(cells[0]).toMatchObject({ role: 'green', bold: true });
    });

    test('a failed row ends in the cross', () => {
        const props = { ...BASE, isErrored: true };
        const cells = standaloneCells(view({ props }), 120);
        expect(cells.at(-1)?.text).toBe('✕');
    });

    test('a running row twinkles in the icon place and has no tick', () => {
        const props = { ...BASE, isRunning: true };
        const seen = [0, 1, 2, 3].map(
            (frame) => standaloneCells(view({ props, frame }), 120)[0]?.text,
        );
        expect(seen).toEqual(['✦', '✧', '⋆', '✧']);
        const cells = standaloneCells(view({ props }), 120);
        expect(cells[0]?.role).toBe('warn');
        expect(texts(cells)).not.toContain('✓');
    });

    for (const width of WIDTHS) {
        test(`a long Bash row fits ${String(width)} columns`, () => {
            const cells = standaloneCells(view({}), width);
            const line = texts(cells).join(' ');
            expect(displayWidth(line)).toBeLessThanOrEqual(width);
            expect(line.startsWith('>_ Bash')).toBe(true);
        });
    }

    test('an Agent row has face, bar, dim plugin prefix, name, description', () => {
        const props = {
            ...BASE,
            tool: 'Agent',
            input: {
                // eslint-disable-next-line @typescript-eslint/naming-convention -- the Agent tool's field name
                subagent_type: 'mightymodels:workers:engineer',
                description: 'Build the thing',
            },
        };
        const cells = standaloneCells(
            view({
                props,
                agent: {
                    model: 'sonnet',
                    type: 'mightymodels:workers:engineer',
                },
            }),
            120,
        );
        expect(texts(cells)).toEqual([
            '☺',
            '▍',
            'mightymodels:workers:',
            'engineer',
            'Build the thing',
            '✓',
        ]);
        expect(cells[1]?.role).toBe('agentOther');
        expect(cells[2]?.role).toBe('dim');
        expect(cells[3]).toMatchObject({ role: 'text', glued: true });
        expect(cells.map((cell) => cell.text).join('')).not.toContain('█');
    });

    for (const width of WIDTHS) {
        test(`a long Agent row fits ${String(width)} columns`, () => {
            const props = {
                ...BASE,
                tool: 'Agent',
                // eslint-disable-next-line @typescript-eslint/naming-convention -- the Agent tool's field name
                input: { subagent_type: 'Explore', description: LONG },
            };
            const cells = standaloneCells(
                view({ props, agent: { model: 'haiku', type: 'Explore' } }),
                width,
            );
            const line = texts(cells).join(' ');
            expect(displayWidth(line)).toBeLessThanOrEqual(width);
            expect(cells[1]?.role).toBe('agentExplore');
        });
    }
});

const MOUNT_PROPS = {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
    tool_use_id: 'u1',
    tool: 'Bash',
    input: { command: 'ls -la' },
    isRunning: false,
    isErrored: false,
    isInterrupted: false,
};

const SKILL = {
    ...BASE,
    tool: 'Skill',
    input: { skill: 'mightymodels:one-shot' },
};

function skillRow(loadFrame: number | null, columns = 120) {
    const props = { ...SKILL };
    return standaloneCells(view({ props, loadFrame }), columns);
}

describe('a Skill row plays once per load', () => {
    test('the icon place bursts then settles on the icon', () => {
        const seen = [0, 1, 2, 3].map((n) => skillRow(n)[0]?.text);
        const icon = toolGlyph('Skill', 'unicode').glyph;
        expect(seen).toEqual(['·', '✧', '✦', icon]);
    });

    test('the skill name is the target in fuchsia', () => {
        const cells = skillRow(null);
        expect(texts(cells)).toEqual([
            toolGlyph('Skill', 'unicode').glyph,
            'Skill',
            'mightymodels:one-shot',
            '✓',
        ]);
        expect(cells[2]?.role).toBe('fuchsia');
    });

    test('a highlight sweeps the name once, then it is still', () => {
        const first = skillRow(3);
        expect(texts(first).slice(2, 4)).toEqual(['mig', 'htymodels:one-shot']);
        expect(first[2]?.role).toBe('text');
        const last = skillRow(3 + 'mightymodels:one-shot'.length - 3);
        expect(last.at(-2)?.role).toBe('text');
        const after = skillRow(3 + 'mightymodels:one-shot'.length);
        expect(texts(after).slice(2, 3)).toEqual(['mightymodels:one-shot']);
        expect(after[2]?.role).toBe('fuchsia');
    });

    test('the same frame draws the same row every time', () => {
        expect(skillRow(5)).toEqual(skillRow(5));
    });

    for (const width of WIDTHS) {
        test(`every frame fits ${String(width)} columns`, () => {
            for (const n of [0, 1, 2, 3, 9, 30]) {
                const cells = skillRow(n, width);
                const total = texts(cells).join(' ');
                expect(displayWidth(total)).toBeLessThanOrEqual(width);
            }
        });
    }
});

describe('toolUseCells fitted to the window', () => {
    for (const width of WIDTHS) {
        test(`a long expanded row fits ${String(width)} columns`, () => {
            const props = {
                ...BASE,
                tool: 'Bash',
                input: { command: LONG },
            };
            const cells = toolUseCells(props, 'unicode', width);
            const line = texts(cells).join(' ');
            expect(displayWidth(line)).toBeLessThanOrEqual(width);
            expect(line.startsWith('>_ Bash')).toBe(true);
        });
    }
});

const PIPELINE = 'git log --oneline | grep "fix" > out.txt';

function rowText(cells: ReadonlyArray<{ text: string; glued?: boolean }>) {
    return cells
        .map((cell, index) => {
            const lead = index === 0 || cell.glued === true ? '' : ' ';
            return `${lead}${cell.text}`;
        })
        .join('');
}

const GLYPH_EXTRA =
    displayWidth(toolGlyph('Bash', 'unicode').glyph) -
    displayWidth(toolGlyph('Glob', 'unicode').glyph);

function bashProps(command: string) {
    return { ...BASE, tool: 'Bash', input: { command } };
}

describe('a Bash command is coloured by the bash lexer', () => {
    test('the command splits into cells in the syntax roles', () => {
        const cells = standaloneCells(
            view({ props: bashProps(PIPELINE) }),
            200,
        );
        const roleOf = (text: string) =>
            cells.find((cell) => cell.text.trim() === text)?.role;
        expect(roleOf('git')).toBe(SYNTAX_COLOR.command);
        expect(roleOf('--oneline')).toBe(SYNTAX_COLOR.flag);
        expect(roleOf('|')).toBe(SYNTAX_COLOR.operator);
        expect(roleOf('"fix"')).toBe(SYNTAX_COLOR.string);
    });

    test('the expanded row is coloured the same way', () => {
        const cells = toolUseCells(bashProps(PIPELINE), 'unicode', 200);
        const flag = cells.find((cell) => cell.text === '--oneline');
        expect(flag?.role).toBe(SYNTAX_COLOR.flag);
    });

    test('the joined text equals the uncoloured row at every width', () => {
        for (const width of [30, 45, 60, 80, 200]) {
            const bash = standaloneCells(
                view({ props: bashProps(PIPELINE) }),
                width,
            );
            const plain = standaloneCells(
                view({
                    props: {
                        ...BASE,
                        tool: 'Glob',
                        input: { pattern: PIPELINE },
                    },
                }),
                width - GLYPH_EXTRA,
            );
            expect(rowText(bash.slice(2))).toBe(rowText(plain.slice(2)));
        }
    });

    test('a cut command keeps the colours of what remains and its ellipsis', () => {
        const cells = standaloneCells(view({ props: bashProps(PIPELINE) }), 30);
        const line = rowText(cells);
        expect(displayWidth(line)).toBeLessThanOrEqual(30);
        expect(line).toContain('…');
        expect(cells.find((cell) => cell.text === 'git')?.role).toBe(
            SYNTAX_COLOR.command,
        );
    });

    test('a command over 2000 characters is cut before it is lexed', () => {
        const cells = bashCells(`echo ${'a '.repeat(2000)}`);
        expect(cells.map((cell) => cell.text).join('')).toHaveLength(2000);
    });

    test('every theme paints each role with its own syntax colour', () => {
        for (const id of THEME_IDS) {
            const theme = resolveTheme(id);
            for (const role of SYNTAX_ROLES) {
                expect(theme.colors[SYNTAX_COLOR[role]]).toBe(
                    theme.syntax[role],
                );
            }
        }
    });
});

describe('registerToolUse', () => {
    test('the expanded row starts with the glyph, name and target', async ($) => {
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'ToolUse',
            requestId: 'u1',
            props: { ...MOUNT_PROPS, isExpanded: true },
            viewport: { columns: 120, rows: 20 },
        });
        expect(await m.find({ type: 'Text', text: 'Bash' })).toBeDefined();
        expect(await m.find({ type: 'Text', text: ' ls' })).toBeDefined();
        expect(await m.find({ type: 'Text', text: '-la' })).toBeDefined();
        await m.drawn();
        await m.unmount();
    });

    test('the compact row is drawn here with the Bash icon', async ($) => {
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'ToolUse',
            requestId: 'u2',
            props: { ...MOUNT_PROPS, isExpanded: false },
            viewport: { columns: 120, rows: 20 },
        });
        expect(await m.find({ type: 'Text', text: '>_' })).toBeDefined();
        expect(await m.find({ type: 'Text', text: ' Bash' })).toBeDefined();
        await m.drawn();
        await m.unmount();
    });
});
