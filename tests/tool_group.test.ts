/**
 * Tool group surface: summarizeGroup and groupCells by hand, then the site
 * mounted through the kit with two calls that the feed in state holds.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import type { ToolCall } from '../src/adapter/state';
import { toolGlyph } from '../src/palette/glyphs';
import { groupCells, summarizeGroup } from '../src/surfaces/tool_group';

function makeCall(
    id: string,
    tool: string,
    status: ToolCall['status'],
): ToolCall {
    return {
        id,
        at: 0,
        turn: 1,
        agentId: null,
        tool,
        target: '',
        result: '',
        durationMs: null,
        status,
        error: null,
        sinceTurnMs: null,
        fingerprint: id,
    };
}

const CALLS = [
    makeCall('a', 'Read', 'ok'),
    makeCall('b', 'Read', 'failed'),
    makeCall('c', 'Bash', 'running'),
];

function stubFeed(on: On, feed: readonly ToolCall[]): void {
    mock.clock(on);
    on('state.get', () => ({
        value: { value: { feed, fingerprints: {}, loop: null }, version: 1 },
    }));
}

describe('summarizeGroup', () => {
    test('counts per tool, total, failed and running', () => {
        expect(summarizeGroup(CALLS)).toEqual({
            tools: [
                { tool: 'Read', count: 2 },
                { tool: 'Bash', count: 1 },
            ],
            total: 3,
            failed: 1,
            running: 1,
        });
    });

    test('an empty group is all zero', () => {
        expect(summarizeGroup([])).toEqual({
            tools: [],
            total: 0,
            failed: 0,
            running: 0,
        });
    });
});

function texts(cells: ReadonlyArray<{ text: string }>): string[] {
    return cells.map((cell) => cell.text);
}

describe('groupCells', () => {
    test('orders tools, calls, failed, running and the pointer', () => {
        const cells = groupCells(summarizeGroup(CALLS), 'unicode');
        const read = toolGlyph('Read', 'unicode');
        expect(texts(cells)).toEqual([
            `${read.glyph}2`,
            `${toolGlyph('Bash', 'unicode').glyph}1`,
            '3 calls',
            '1 failed',
            '1 running',
            'full feed in the tools pane ↓',
        ]);
        expect(cells[0]?.role).toBe(read.role);
        expect(cells[3]?.role).toBe('bad');
    });

    test('omits failed and running at zero and says 1 call', () => {
        const cells = groupCells(
            summarizeGroup([makeCall('a', 'Grep', 'ok')]),
            'unicode',
        );
        expect(texts(cells)).toEqual([
            `${toolGlyph('Grep', 'unicode').glyph}1`,
            '1 call',
            'full feed in the tools pane ↓',
        ]);
    });

    test('tools without a glyph of their own share one cell', () => {
        const cells = groupCells(
            summarizeGroup([
                makeCall('a', 'Mystery', 'ok'),
                makeCall('b', 'Oddity', 'ok'),
                makeCall('c', 'Mystery', 'ok'),
            ]),
            'unicode',
        );
        expect(texts(cells).slice(0, 2)).toEqual(['▪3', '3 calls']);
    });

    test('an empty run has no cells', () => {
        expect(groupCells(summarizeGroup([]), 'unicode')).toEqual([]);
    });
});

const RUN = [
    makeCall('g1', 'Grep', 'ok'),
    makeCall('g2', 'Grep', 'ok'),
    makeCall('r1', 'Read', 'ok'),
    makeCall('r2', 'Read', 'ok'),
    makeCall('r3', 'Read', 'ok'),
    makeCall('e1', 'Edit', 'ok'),
    makeCall('e2', 'Edit', 'ok'),
    makeCall('b1', 'Bash', 'failed'),
    makeCall('b2', 'Bash', 'running'),
    makeCall('x1', 'REPL', 'ok'),
    makeCall('x2', 'Poll', 'ok'),
    makeCall('x3', 'Poll', 'ok'),
];

const POINTER_TEXT = 'full feed in the tools pane ↓';

async function mountRun($: Engine, on: On, columns: number) {
    stubFeed(on, RUN);
    return $.ui.mount({
        plugin: 'hudmaxx',
        surface: 'terminal',
        component: 'ToolGroup',
        requestId: `width-${String(columns)}`,
        props: {
            calls: RUN.map((call) => ({
                // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
                tool_use_id: call.id,
                tool: call.tool,
                input: {},
                isRunning: call.status === 'running',
                isErrored: call.status === 'failed',
                isInterrupted: false,
            })),
            isActive: true,
            isExpanded: false,
        },
        viewport: { columns, rows: 20 },
    });
}

describe('registerToolGroup', () => {
    test('at 80 columns the pointer drops and no cell is cut', async ($, on) => {
        const m = await mountRun($, on, 80);
        expect(await m.find({ type: 'Text', text: '12 calls' })).toBeDefined();
        expect(await m.find({ type: 'Text', text: '1 failed' })).toBeDefined();
        expect(
            await m.find({ type: 'Text', text: POINTER_TEXT }),
        ).toBeUndefined();
        await m.drawn();
        await m.unmount();
    });

    test('at 200 columns the pointer is drawn', async ($, on) => {
        const m = await mountRun($, on, 200);
        expect(
            await m.find({ type: 'Text', text: POINTER_TEXT }),
        ).toBeDefined();
        await m.drawn();
        await m.unmount();
    });

    test('draws one summary line for a folded group', async ($, on) => {
        stubFeed(on, CALLS);
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'ToolGroup',
            requestId: 'collapsed-test',
            props: {
                calls: CALLS.map((call) => ({
                    // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
                    tool_use_id: call.id,
                    tool: call.tool,
                    input: {},
                    isRunning: call.status === 'running',
                    isErrored: call.status === 'failed',
                    isInterrupted: false,
                })),
                isActive: true,
                isExpanded: false,
            },
            viewport: { columns: 120, rows: 20 },
        });
        expect(await m.find({ type: 'Text', text: '1 failed' })).toBeDefined();
        expect(await m.find({ type: 'Text', text: '3 calls' })).toBeDefined();
        await m.drawn();
        await m.unmount();
    });
});
