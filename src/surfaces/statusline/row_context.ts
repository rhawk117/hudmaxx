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
const PERCENT = 100;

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

/**
 * Where the auto-compact threshold sits, in percent of the window. Null means
 * auto-compaction is off; the fallback stands in until the threshold is read.
 */
function compactPercent(view: StatusView): number | null {
    const compact = view.measure.autoCompact;
    if (compact === null) {
        return COMPACT_AT_PERCENT;
    }
    if (!compact.isEnabled) {
        return null;
    }
    const window = view.measure.contextWindow;
    const threshold = compact.thresholdTokens;
    if (threshold === null || window === null || window <= 0) {
        return COMPACT_AT_PERCENT;
    }
    return (threshold / window) * PERCENT;
}

function gaugeLead(view: StatusView, markerPercent: number | null): Cell[] {
    const percent = view.measure.contextPercent;
    if (percent === null) {
        return [];
    }
    const cells = gaugeCells(percent, GAUGE_WIDTH, {
        markerPercent,
        fillRole: percentRole(view, percent),
    });
    return [...cells, { text: ' ', priority: 0, role: 'dim' }];
}

export function buildContextRow(view: StatusView, columns: number): Cell[] {
    const compactAt = compactPercent(view);
    const trend = contextTrend(
        view.measure.samples.context,
        view.measure.contextWindow,
        compactAt,
    );
    const facts = [
        percentCell(view),
        perTurnCell(trend.addedPerTurn),
        turnsLeftCell(trend.turnsLeft),
    ].filter((cell): cell is Cell => cell !== null);
    const bar = gaugeLead(view, compactAt);
    const lead = LABEL_WIDTH + bar.length <= columns ? bar : [];
    const groups: Group[] = [{ cells: facts, priority: 1 }];
    const [label, ...rest] = labelledRow(LABEL, groups, columns - lead.length);
    if (label === undefined) {
        return rest;
    }
    return [label, ...lead, ...rest];
}
