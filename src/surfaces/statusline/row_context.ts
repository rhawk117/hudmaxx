/**
 * Status line row 4: context sparkline, percent of the window, tokens added
 * per turn and estimated turns until compaction. Pure: everything arrives in
 * the view, and a fact that is missing drops its cell.
 */
import { formatPercent, formatTokens } from '../../render/format';
import { fitSegments } from '../../render/layout';
import type { Cell } from '../../render/layout';
import { sparkline } from '../../render/spark';
import { COMPACT_AT_PERCENT, contextTrend } from '../../signals/context';

import type { StatusView } from './index';

const SEPARATOR = '  ';
const SPARK_WIDTH = 12;

const PRIORITY = {
    percent: 4,
    spark: 3,
    perTurn: 2,
    turnsLeft: 1,
} as const;

function percentRole(view: StatusView, percent: number): Cell['role'] {
    const limits = view.config.thresholds;
    if (percent < limits.contextGradeB) {
        return 'ok';
    }
    if (percent < limits.contextGradeC) {
        return 'info';
    }
    if (percent < limits.contextGradeD) {
        return 'note';
    }
    if (percent < limits.contextGradeF) {
        return 'warn';
    }
    return 'bad';
}

function sparkCell(view: StatusView): Cell | null {
    const samples = view.measure.samples.context;
    if (samples.length === 0) {
        return null;
    }
    const text = `ctx ${sparkline(samples, SPARK_WIDTH)}`;
    return { text, priority: PRIORITY.spark, role: 'accent' };
}

function percentCell(view: StatusView): Cell | null {
    const percent = view.measure.contextPercent;
    if (percent === null) {
        return null;
    }
    const text = formatPercent(percent);
    return {
        text,
        priority: PRIORITY.percent,
        role: percentRole(view, percent),
    };
}

function perTurnCell(added: number | null): Cell | null {
    if (added === null) {
        return null;
    }
    const text = `+${formatTokens(added)}/turn`;
    return { text, priority: PRIORITY.perTurn, role: 'text' };
}

function turnsLeftCell(left: number | null): Cell | null {
    if (left === null) {
        return null;
    }
    const text = `~${String(left)} turns to compact`;
    return { text, priority: PRIORITY.turnsLeft, role: 'dim' };
}

export function buildContextRow(view: StatusView, columns: number): Cell[] {
    const trend = contextTrend(
        view.measure.samples.context,
        view.measure.contextWindow,
        COMPACT_AT_PERCENT,
    );
    const cells = [
        sparkCell(view),
        percentCell(view),
        perTurnCell(trend.addedPerTurn),
        turnsLeftCell(trend.turnsLeft),
    ].filter((cell): cell is Cell => cell !== null);
    return fitSegments(cells, columns, SEPARATOR);
}
