/**
 * Status line tokens row: input, output and requests; cost per turn and per
 * hour; lines changed; and from 144 columns api against wall time. Pure:
 * everything arrives in the view, and a fact that is missing is left out.
 */
import {
    formatDuration,
    formatMoney,
    formatPercent,
    formatTokens,
} from '../../render/format';
import type { Cell } from '../../render/layout';

import { dotted, span, spaced } from './grid';
import type { Group } from './grid';
import type { StatusView } from './index';

const PERCENT = 100;
const MS_PER_HOUR = 3_600_000;
const MIN_SESSION_MS = 60_000;

function countFact(word: string, count: string): Cell[] {
    return [span(`${word} `, 'dim'), span(count, 'text')];
}

function tokensGroup(view: StatusView): Group {
    const { totals, requestCount } = view.step;
    return dotted([
        countFact('in', formatTokens(totals.input)),
        countFact('out', formatTokens(totals.output)),
        countFact('req', String(requestCount)),
    ]);
}

function sessionCost(view: StatusView): number | null {
    const { costUsd, baselineCostUsd } = view.measure;
    if (costUsd === null) {
        return null;
    }
    return Math.max(0, costUsd - (baselineCostUsd ?? 0));
}

function perTurnFact(view: StatusView, cost: number): Cell[] | null {
    const { number } = view.turn;
    if (number <= 0) {
        return null;
    }
    return [span(formatMoney(cost / number), 'ok'), span('/turn', 'dim')];
}

function perHourFact(view: StatusView, cost: number): Cell[] | null {
    const { startedAt } = view.session;
    if (startedAt === null) {
        return null;
    }
    const elapsed = view.now - startedAt;
    if (elapsed < MIN_SESSION_MS) {
        return null;
    }
    const hours = elapsed / MS_PER_HOUR;
    return [span(formatMoney(cost / hours), 'ok'), span('/h', 'dim')];
}

function costGroup(view: StatusView): Group {
    const cost = sessionCost(view);
    if (cost === null) {
        return [];
    }
    const facts = [perTurnFact(view, cost), perHourFact(view, cost)];
    return dotted(facts.filter((fact) => fact !== null));
}

function linesGroup(view: StatusView): Group {
    const { linesAdded, linesRemoved } = view.measure;
    if (linesAdded === null || linesRemoved === null) {
        return [];
    }
    return spaced([
        [span('lines', 'dim')],
        [span(`+${String(linesAdded)}`, 'ok')],
        [span(`-${String(linesRemoved)}`, 'bad')],
    ]);
}

function sharePercent(view: StatusView): string {
    const wall = view.turn.totalWallMs;
    if (wall <= 0) {
        return '';
    }
    return ` (${formatPercent((view.step.apiMs / wall) * PERCENT)})`;
}

function timeGroup(view: StatusView): Group {
    const api = formatDuration(view.step.apiMs);
    const wall = formatDuration(view.turn.totalWallMs);
    return dotted([
        countFact('api', api),
        countFact('wall', `${wall}${sharePercent(view)}`),
    ]);
}

export function buildTokensRow(view: StatusView): Group[] {
    return [
        tokensGroup(view),
        costGroup(view),
        linesGroup(view),
        timeGroup(view),
    ];
}
