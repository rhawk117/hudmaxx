/**
 * Tool use surface: toolUseCells by hand, then the site mounted through the
 * kit in the expanded and the compact view.
 */
import { describe, expect, test } from 'claude-code/testing';

import { statusGlyph, toolGlyph } from '../src/palette/glyphs';
import { displayWidth } from '../src/render/width';
import { standaloneCells, toolUseCells } from '../src/surfaces/tool_use';
import type { StandaloneView } from '../src/surfaces/tool_use';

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
        expect(await m.find({ type: 'Text', text: ' ls -la' })).toBeDefined();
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
