/**
 * Tool use surface: toolUseCells by hand, then the site mounted through the
 * kit in the expanded and the compact view.
 */
import { describe, expect, test } from 'claude-code/testing';

import { statusGlyph, toolGlyph } from '../src/palette/glyphs';
import { toolUseCells } from '../src/surfaces/tool_use';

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

const MOUNT_PROPS = {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
    tool_use_id: 'u1',
    tool: 'Bash',
    input: { command: 'ls -la' },
    isRunning: false,
    isErrored: false,
    isInterrupted: false,
};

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

    test('the compact row is the engine row, unchanged', async ($) => {
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'ToolUse',
            requestId: 'u2',
            props: { ...MOUNT_PROPS, isExpanded: false },
            viewport: { columns: 120, rows: 20 },
        });
        expect(await m.find({ type: 'Text', text: 'Bash' })).toBeUndefined();
        await m.drawn();
        await m.unmount();
    });
});
