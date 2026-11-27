/**
 * Status line row 3: 5-hour and 7-day usage sparklines with pace and reset,
 * then API-equivalent cost per turn and per hour. Pure: everything arrives in
 * the view, and a fact that is missing drops its cell.
 */
import { formatMoney, formatResetTime } from '../../render/format';
import { fitSegments } from '../../render/layout';
import type { Cell } from '../../render/layout';
import { sparkline } from '../../render/spark';
import { apiCost } from '../../signals/cost';
import { FIVE_HOUR_MS, SEVEN_DAY_MS, computePace } from '../../signals/pace';

import type { StatusView } from './index';

const SEPARATOR = '  ';
const SPARK_WIDTH = 8;
const MS_PER_HOUR = 3_600_000;
const RATIO_DIGITS = 1;
const PACE_BEHIND = 1.1;
const PACE_WATCH = 0.9;

const PRIORITY = {
    fiveHour: 4,
    sevenDay: 3,
    perTurn: 2,
    perHour: 1,
} as const;

interface WindowSpec {
    kind: string;
    label: string;
    windowMs: number;
    priority: number;
}

const FIVE_HOUR: WindowSpec = {
    kind: 'five_hour',
    label: '5h',
    windowMs: FIVE_HOUR_MS,
    priority: PRIORITY.fiveHour,
};

const SEVEN_DAY: WindowSpec = {
    kind: 'seven_day',
    label: '7d',
    windowMs: SEVEN_DAY_MS,
    priority: PRIORITY.sevenDay,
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

function windowCell(
    view: StatusView,
    spec: WindowSpec,
    samples: readonly number[],
): Cell {
    const limit = view.measure.limits.find((entry) => entry.kind === spec.kind);
    const pace = computePace(limit ?? null, spec.windowMs, view.now);
    if (limit === undefined || pace === null) {
        return {
            text: `${spec.label} n/a`,
            priority: spec.priority,
            role: 'dim',
        };
    }
    const spark = sparkline(samples, SPARK_WIDTH);
    const ratio = `${pace.ratio.toFixed(RATIO_DIGITS)}x`;
    const reset = formatResetTime(view.now + pace.msToReset);
    return {
        text: `${spec.label} ${spark} ${ratio} ${reset}`,
        priority: spec.priority,
        role: paceRole(pace.ratio),
    };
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
    if (total === null || view.turn.number <= 0) {
        return null;
    }
    const average = total / view.turn.number;
    const spark = sparkline(turnCosts(view.measure.samples.cost), SPARK_WIDTH);
    return {
        text: `API-eq ${spark} ${formatMoney(average)}/turn`,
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
    const cells = [
        windowCell(view, FIVE_HOUR, samples.fiveHour),
        windowCell(view, SEVEN_DAY, samples.sevenDay),
        perTurnCell(view, total),
        perHourCell(view, total),
    ].filter((cell): cell is Cell => cell !== null);
    return fitSegments(cells, columns, SEPARATOR);
}
