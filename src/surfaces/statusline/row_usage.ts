/**
 * Status line row 3: 5-hour and 7-day usage sparklines with pace and reset,
 * then API-equivalent cost per turn and per hour. Pure: everything arrives in
 * the view, and a fact that is missing drops its cell.
 */
import {
    formatMoney,
    formatPercent,
    formatResetTime,
} from '../../render/format';
import { MARKS } from '../../palette/glyphs';
import { labelledRow } from '../../render/groups';
import type { Group } from '../../render/groups';
import type { Cell } from '../../render/layout';
import { sparkline } from '../../render/spark';
import { apiCost } from '../../signals/cost';
import { FIVE_HOUR_MS, SEVEN_DAY_MS, computePace } from '../../signals/pace';
import type { RateLimit } from '../../adapter/state';
import type { Pace } from '../../signals/pace';

import type { StatusView } from './index';

const LABEL = 'limits';
const SPARK_WIDTH = 8;
const MS_PER_HOUR = 3_600_000;
const RATIO_DIGITS = 1;
const PACE_BEHIND = 1.1;
const PACE_WATCH = 0.9;

const PRIORITY = {
    fiveHour: 9,
    sevenDay: 8,
    resetFive: 5,
    resetSeven: 4,
    pace: 3,
    perTurn: 2,
    perHour: 1,
} as const;

interface WindowSpec {
    kind: string;
    label: string;
    windowMs: number;
    priority: number;
    resetPriority: number;
    paceShown: boolean;
}

const FIVE_HOUR: WindowSpec = {
    kind: 'five_hour',
    label: '5h',
    windowMs: FIVE_HOUR_MS,
    priority: PRIORITY.fiveHour,
    resetPriority: PRIORITY.resetFive,
    paceShown: true,
};

const SEVEN_DAY: WindowSpec = {
    kind: 'seven_day',
    label: '7d',
    windowMs: SEVEN_DAY_MS,
    priority: PRIORITY.sevenDay,
    resetPriority: PRIORITY.resetSeven,
    paceShown: false,
};

function paceRole(ratio: number): Cell['role'] {
    if (ratio > PACE_BEHIND) {
        return 'warn';
    }
    if (ratio > PACE_WATCH) {
        return 'note';
    }
    return 'info';
}

interface Reading {
    limit: RateLimit | undefined;
    pace: Pace | null;
}

function windowCell(
    spec: WindowSpec,
    reading: Reading,
    samples: readonly number[],
): Cell {
    const { limit, pace } = reading;
    if (limit === undefined) {
        return {
            text: `${spec.label} n/a`,
            priority: spec.priority,
            role: 'dim',
        };
    }
    const spark = sparkline(samples, SPARK_WIDTH);
    const percent = formatPercent(limit.percentUsed);
    return {
        text: `${spec.label} ${spark} ${percent}`,
        priority: spec.priority,
        role: paceRole(pace?.ratio ?? 0),
    };
}

function paceCell(spec: WindowSpec, pace: Pace | null): Cell | null {
    if (pace === null || !spec.paceShown) {
        return null;
    }
    const ratio = pace.ratio.toFixed(RATIO_DIGITS);
    return {
        text: `pace ${ratio}${MARKS.times}`,
        priority: PRIORITY.pace,
        role: paceRole(pace.ratio),
    };
}

function resetCell(
    view: StatusView,
    spec: WindowSpec,
    pace: Pace | null,
): Cell | null {
    if (pace === null) {
        return null;
    }
    const reset = formatResetTime(view.now + pace.msToReset);
    return {
        text: `${MARKS.arrow} ${reset}`,
        priority: spec.resetPriority,
        role: 'dim',
    };
}

function windowGroup(
    view: StatusView,
    spec: WindowSpec,
    samples: readonly number[],
): Group {
    const limit = view.measure.limits.find((entry) => entry.kind === spec.kind);
    const pace = computePace(limit ?? null, spec.windowMs, view.now);
    const cells = [
        windowCell(spec, { limit, pace }, samples),
        paceCell(spec, pace),
        resetCell(view, spec, pace),
    ].filter((cell): cell is Cell => cell !== null);
    return { cells, priority: spec.priority };
}

function requestTotal(view: StatusView): number | null {
    const isFast = view.session.isFastMode === true;
    const costs = view.step.requests
        .map((request) => apiCost(request, request.model, isFast))
        .filter((cost): cost is number => cost !== null);
    if (costs.length === 0) {
        return null;
    }
    return costs.reduce((sum, cost) => sum + cost, 0);
}

function sessionCost(view: StatusView): number | null {
    return view.measure.costUsd ?? requestTotal(view);
}

function turnCosts(totals: readonly number[]): number[] {
    return totals.slice(1).map((total, index) => total - (totals[index] ?? 0));
}

function perTurnCell(view: StatusView, total: number | null): Cell | null {
    const { baselineCostUsd } = view.measure;
    if (total === null || baselineCostUsd === null || view.turn.number <= 0) {
        return null;
    }
    const average = (total - baselineCostUsd) / view.turn.number;
    const spark = sparkline(turnCosts(view.measure.samples.cost), SPARK_WIDTH);
    return {
        text: `$/turn ${spark} ${MARKS.approx}${formatMoney(average)} API-eq`,
        priority: PRIORITY.perTurn,
        role: 'text',
    };
}

function perHourCell(view: StatusView, total: number | null): Cell | null {
    const { startedAt } = view.session;
    if (total === null || startedAt === null) {
        return null;
    }
    const hours = (view.now - startedAt) / MS_PER_HOUR;
    if (hours <= 0) {
        return null;
    }
    return {
        text: `${formatMoney(total / hours)}/h`,
        priority: PRIORITY.perHour,
        role: 'text',
    };
}

export function buildUsageRow(view: StatusView, columns: number): Cell[] {
    const total = sessionCost(view);
    const { samples } = view.measure;
    const cost = [perTurnCell(view, total), perHourCell(view, total)].filter(
        (cell): cell is Cell => cell !== null,
    );
    const groups: Group[] = [
        windowGroup(view, FIVE_HOUR, samples.fiveHour),
        windowGroup(view, SEVEN_DAY, samples.sevenDay),
        { cells: cost, priority: PRIORITY.perTurn },
    ];
    return labelledRow(LABEL, groups, columns);
}
