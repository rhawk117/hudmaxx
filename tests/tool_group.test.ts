/**
 * Tool group surface: summarizeGroup and groupCells by hand, then the site
 * mounted through the kit with two calls that the feed in state holds.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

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

describe('groupCells', () => {
    test('orders tools, total, failed, running and the pointer', () => {
        const cells = groupCells(summarizeGroup(CALLS), 'unicode');
        const read = toolGlyph('Read', 'unicode');
        expect(cells.map((cell) => cell.text)).toEqual([
            `${read.glyph} 2`,
            `${toolGlyph('Bash', 'unicode').glyph} 1`,
            '3 total',
            '1 failed',
            '1 running',
            'feed in tools pane',
        ]);
        expect(cells[0]?.role).toBe(read.role);
        expect(cells[3]?.role).toBe('bad');
    });

    test('omits failed and running at zero', () => {
        const cells = groupCells(
            summarizeGroup([makeCall('a', 'Grep', 'ok')]),
            'unicode',
        );
        expect(cells.map((cell) => cell.text)).toHaveLength(3);
    });
});

describe('registerToolGroup', () => {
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
        expect(m.find({ type: 'Text', text: '1 failed' })).toBeDefined();
        expect(m.find({ type: 'Text', text: '  3 total' })).toBeDefined();
        await m.drawn();
        await m.unmount();
    });
});
