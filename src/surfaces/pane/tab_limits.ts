/**
 * Limits tab: one row per usage window, five-hour then seven-day, always
 * both. A row is the label, a bar of the share used and the percent, then
 * the pace ratio and the reset time in New York; a window the session does
 * not report shows its label and n/a. Pure: the view comes in, rows of cells
 * go out; a missing fact drops its cell.
 */
import type { RateLimit } from '../../adapter/state';
import { GAUGE_GLYPHS, MARKS } from '../../palette/glyphs';
import type { ColorRole } from '../../palette/themes';
import { formatPercent, formatResetTime } from '../../render/format';
import { fitRow, groupCells } from '../../render/groups';
import type { Group } from '../../render/groups';
import type { Cell } from '../../render/layout';
import { padEnd } from '../../render/width';
import { FIVE_HOUR_MS, SEVEN_DAY_MS, computePace } from '../../signals/pace';
import type { Pace } from '../../signals/pace';

import type { PaneView, TabBuilder } from './index';

const PERCENT_MAX = 100;
const BAR_MIN = 4;
const BAR_MAX = 24;
const PERCENT_WIDTH = 4;
const PACE_WIDTH = 6;
const RATIO_DIGITS = 1;
const NOT_REPORTED = 'n/a';
const ROW_FIXED_WIDTH = 30;

const WINDOW_PRIORITY = 9;
const RESET_PRIORITY = 5;
const PACE_PRIORITY = 3;

interface WindowSpec {
    kind: string;
    label: string;
    windowMs: number;
}

const WINDOWS: readonly WindowSpec[] = [
    { kind: 'five_hour', label: '5h', windowMs: FIVE_HOUR_MS },
    { kind: 'seven_day', label: '7d', windowMs: SEVEN_DAY_MS },
];

/** A bar of filled and empty blocks, `width` cells wide, for a percent used. */
export function usageBar(percent: number, width: number): string {
    if (!Number.isInteger(width) || width <= 0) {
        return '';
    }
    const clamped = Math.min(PERCENT_MAX, Math.max(0, percent));
    const share = Number.isFinite(clamped) ? clamped : 0;
    const filled = Math.round((share * width) / PERCENT_MAX);
    return (
        GAUGE_GLYPHS.filled.repeat(filled) +
        GAUGE_GLYPHS.empty.repeat(width - filled)
    );
}

function barWidth(columns: number): number {
    return Math.min(BAR_MAX, Math.max(BAR_MIN, columns - ROW_FIXED_WIDTH));
}

function windowRole(pace: Pace | null, limit: number): ColorRole {
    if (pace !== null && pace.ratio > limit) {
        return 'warn';
    }
    return 'text';
}

function windowCell(
    spec: WindowSpec,
    reading: { limit: RateLimit; pace: Pace | null },
    options: { width: number; paceLimit: number },
): Cell {
    const bar = usageBar(reading.limit.percentUsed, options.width);
    const percent = padEnd(
        formatPercent(reading.limit.percentUsed),
        PERCENT_WIDTH,
    );
    return {
        text: `${spec.label} ${bar} ${percent}`,
        priority: WINDOW_PRIORITY,
        role: windowRole(reading.pace, options.paceLimit),
    };
}

function paceCell(pace: Pace | null, paceLimit: number): Cell {
    const text =
        pace === null
            ? ''
            : `${pace.ratio.toFixed(RATIO_DIGITS)}${MARKS.times}`;
    return {
        text: padEnd(text, PACE_WIDTH),
        priority: PACE_PRIORITY,
        role: windowRole(pace, paceLimit),
    };
}

function resetCell(limit: RateLimit): Cell | null {
    if (limit.resetsAt === null) {
        return null;
    }
    return {
        text: `${MARKS.arrow} ${formatResetTime(limit.resetsAt)}`,
        priority: RESET_PRIORITY,
        role: 'dim',
    };
}

function missingRow(spec: WindowSpec): Group[] {
    const cell: Cell = {
        text: `${spec.label} ${NOT_REPORTED}`,
        priority: WINDOW_PRIORITY,
        role: 'dim',
    };
    return [{ cells: [cell], priority: WINDOW_PRIORITY }];
}

function windowGroups(
    spec: WindowSpec,
    view: PaneView,
    columns: number,
): Group[] {
    const limit = view.measure.limits.find((entry) => entry.kind === spec.kind);
    if (limit === undefined) {
        return missingRow(spec);
    }
    const pace = computePace(limit, spec.windowMs, view.now);
    const paceLimit = view.config.thresholds.paceRatioLimit;
    const reset = resetCell(limit);
    const head = windowCell(
        spec,
        { limit, pace },
        { width: barWidth(columns), paceLimit },
    );
    const groups: Group[] = [{ cells: [head], priority: WINDOW_PRIORITY }];
    if (reset !== null) {
        groups.push(
            { cells: [paceCell(pace, paceLimit)], priority: PACE_PRIORITY },
            { cells: [reset], priority: RESET_PRIORITY },
        );
    }
    return groups;
}

export function limitsRows(
    view: PaneView,
    columns: number,
    maxRows: number,
): Cell[][] {
    if (maxRows <= 0 || columns <= 0) {
        return [];
    }
    return WINDOWS.map((spec) =>
        groupCells(fitRow(windowGroups(spec, view, columns), columns)),
    ).slice(0, maxRows);
}

export const limitsTab: TabBuilder = limitsRows;
