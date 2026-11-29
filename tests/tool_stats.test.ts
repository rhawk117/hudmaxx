/**
 * Tests for per-tool statistics: medians, running calls, ordering, totals.
 */
import { describe, expect, test } from 'claude-code/testing';
import type { ToolCall } from '../src/adapter/state';
import { toolStats, toolTotals } from '../src/signals/tool_stats';

function call(
    tool: string,
    status: ToolCall['status'],
    durationMs: number | null,
): ToolCall {
    return {
        id: `${tool}-${status}-${String(durationMs)}`,
        at: 0,
        turn: 1,
        agentId: null,
        tool,
        target: '',
        result: '',
        durationMs,
        status,
        error: null,
        sinceTurnMs: null,
        fingerprint: '',
    };
}

describe('toolStats', () => {
    test('computes count, median, max and error rate per tool', () => {
        const rows = toolStats([
            call('Bash', 'ok', 100),
            call('Bash', 'failed', 300),
            call('Bash', 'ok', 200),
            call('Bash', 'ok', 400),
            call('Read', 'ok', 10),
        ]);
        expect(rows).toEqual([
            {
                tool: 'Bash',
                count: 4,
                medianMs: 250,
                maxMs: 400,
                errorPercent: 25,
            },
            {
                tool: 'Read',
                count: 1,
                medianMs: 10,
                maxMs: 10,
                errorPercent: 0,
            },
        ]);
    });

    test('running calls count but have no duration', () => {
        const rows = toolStats([
            call('Edit', 'running', null),
            call('Edit', 'ok', 50),
        ]);
        expect(rows[0]).toMatchObject({ count: 2, medianMs: 50, maxMs: 50 });
    });

    test('a tool whose calls all run has null median and max', () => {
        const rows = toolStats([call('Grep', 'running', null)]);
        expect(rows[0]).toMatchObject({ medianMs: null, maxMs: null });
    });

    test('empty list yields no rows', () => {
        expect(toolStats([])).toEqual([]);
    });
});

describe('toolTotals', () => {
    test('counts total, failed and running', () => {
        expect(
            toolTotals([
                call('a', 'ok', 1),
                call('a', 'failed', 1),
                call('b', 'running', null),
            ]),
        ).toEqual({ total: 3, failed: 1, running: 1 });
    });
});
