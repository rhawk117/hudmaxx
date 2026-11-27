/**
 * Status line row 4: the context gauge with the auto-compact marker, percent
 * of the window, tokens added per turn and estimated turns until compaction.
 * Pure: everything arrives in the view, and a fact that is missing drops its
 * cell.
 */
import { formatPercent, formatTokens } from '../../render/format';
import { gaugeCells } from '../../render/gauge';
import { LABEL_WIDTH, labelledRow } from '../../render/groups';
import type { Group } from '../../render/groups';
import type { Cell } from '../../render/layout';
import { COMPACT_AT_PERCENT, contextTrend } from '../../signals/context';

import type { StatusView } from './index';

const LABEL = 'ctx';
const GAUGE_WIDTH = 14;

const PRIORITY = {
    percent: 3,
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

function percentCell(view: StatusView): Cell | null {
    const percent = view.measure.contextPercent;
    if (percent === null) {
        return null;
    }
    let text = formatPercent(percent);
    const window = view.measure.contextWindow;
    if (window !== null && window > 0) {
        text += ` of ${formatTokens(window)}`;
    }
    return {
        text,
        priority: PRIORITY.percent,
        role: percentRole(view, percent),
    };
}

function perTurnCell(added: number | null): Cell | null {
    if (added === null || added <= 0) {
        return null;
    }
    const text = `+${formatTokens(added)}/turn`;
    return { text, priority: PRIORITY.perTurn, role: 'text' };
}

function turnsLeftCell(left: number | null): Cell | null {
    if (left === null) {
        return null;
    }
    const text = `compaction in ~${String(left)} turns`;
    return { text, priority: PRIORITY.turnsLeft, role: 'dim' };
}

function gaugeLead(view: StatusView): Cell[] {
    const percent = view.measure.contextPercent;
    if (percent === null) {
        return [];
    }
    const cells = gaugeCells(percent, GAUGE_WIDTH, {
        markerPercent: COMPACT_AT_PERCENT,
        fillRole: percentRole(view, percent),
    });
    return [...cells, { text: ' ', priority: 0, role: 'dim' }];
}

export function buildContextRow(view: StatusView, columns: number): Cell[] {
    const trend = contextTrend(
        view.measure.samples.context,
        view.measure.contextWindow,
        COMPACT_AT_PERCENT,
    );
    const facts = [
        percentCell(view),
        perTurnCell(trend.addedPerTurn),
        turnsLeftCell(trend.turnsLeft),
    ].filter((cell): cell is Cell => cell !== null);
    const lead = gaugeLead(view);
    const groups: Group[] = [{ cells: facts, priority: 1 }];
    const row = labelledRow(LABEL, groups, columns - lead.length);
    const [label, ...rest] = row;
    if (label === undefined || LABEL_WIDTH > columns) {
        return row;
    }
    return [label, ...lead, ...rest];
}
