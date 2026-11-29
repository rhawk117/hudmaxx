/**
 * Per-tool statistics from recorded calls: count, median and maximum
 * duration, and error rate. Pure module: a call list in, rows out.
 */
import type { ToolCall } from '../adapter/state';

export interface ToolStats {
    tool: string;
    count: number;
    medianMs: number | null;
    maxMs: number | null;
    errorPercent: number;
}

export interface ToolTotals {
    total: number;
    failed: number;
    running: number;
}

const PERCENT = 100;
const HALF = 2;

function median(sorted: readonly number[]): number | null {
    if (sorted.length === 0) {
        return null;
    }
    const lower = Math.ceil(sorted.length / HALF) - 1;
    const middle = sorted.slice(lower, Math.floor(sorted.length / HALF) + 1);
    return middle.reduce((sum, value) => sum + value, 0) / middle.length;
}

export interface DurationSpan {
    medianMs: number;
    maxMs: number;
}

function finishedDurations(calls: readonly ToolCall[]): number[] {
    const durations: number[] = [];
    for (const call of calls) {
        if (call.status !== 'running' && call.durationMs !== null) {
            durations.push(call.durationMs);
        }
    }
    return durations.sort((a, b) => a - b);
}

/** Median and maximum over the finished calls; null when none finished. */
export function durationSpan(calls: readonly ToolCall[]): DurationSpan | null {
    const sorted = finishedDurations(calls);
    const medianMs = median(sorted);
    if (medianMs === null) {
        return null;
    }
    return { medianMs, maxMs: Math.max(...sorted) };
}

function groupByTool(calls: readonly ToolCall[]): Map<string, ToolCall[]> {
    const groups = new Map<string, ToolCall[]>();
    for (const call of calls) {
        const group = groups.get(call.tool);
        if (group === undefined) {
            groups.set(call.tool, [call]);
        } else {
            group.push(call);
        }
    }
    return groups;
}

function statsFor(tool: string, calls: readonly ToolCall[]): ToolStats {
    const durations: number[] = [];
    let failed = 0;
    for (const call of calls) {
        if (call.status === 'failed') {
            failed += 1;
        }
        if (call.status !== 'running' && call.durationMs !== null) {
            durations.push(call.durationMs);
        }
    }
    durations.sort((a, b) => a - b);
    return {
        tool,
        count: calls.length,
        medianMs: median(durations),
        maxMs: durations.length === 0 ? null : Math.max(...durations),
        errorPercent: (failed / calls.length) * PERCENT,
    };
}

/** One row per tool, most used first; ties keep first-seen order. */
export function toolStats(calls: readonly ToolCall[]): ToolStats[] {
    const rows: ToolStats[] = [];
    for (const [tool, group] of groupByTool(calls)) {
        rows.push(statsFor(tool, group));
    }
    return rows.sort((a, b) => b.count - a.count);
}

export function toolTotals(calls: readonly ToolCall[]): ToolTotals {
    const totals: ToolTotals = { total: calls.length, failed: 0, running: 0 };
    for (const call of calls) {
        if (call.status === 'failed') {
            totals.failed += 1;
        } else if (call.status === 'running') {
            totals.running += 1;
        }
    }
    return totals;
}
