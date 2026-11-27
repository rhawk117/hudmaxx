/**
 * Status line row 2: token split, requests, API against wall time, lines
 * changed and session name. Pure: everything arrives in the view, and a fact
 * that is missing drops its cell.
 */
import {
    formatDuration,
    formatPercent,
    formatTokens,
} from '../../render/format';
import { labelledRow } from '../../render/groups';
import type { Group } from '../../render/groups';
import type { Cell } from '../../render/layout';

import type { StatusView } from './index';

const LABEL = 'tokens';
const PERCENT = 100;

const PRIORITY = {
    input: 24,
    cacheRead: 23,
    cacheWrite: 22,
    output: 21,
    requests: 4,
    time: 3,
    lines: 2,
    name: 1,
} as const;

const GROUP_PRIORITY = {
    tokens: 5,
    requests: 4,
    time: 3,
    lines: 2,
    name: 1,
} as const;

function inputCell(view: StatusView): Cell {
    const text = `in ${formatTokens(view.step.totals.input)}`;
    return { text, priority: PRIORITY.input, role: 'text' };
}

function outputCell(view: StatusView): Cell {
    const text = `out ${formatTokens(view.step.totals.output)}`;
    return { text, priority: PRIORITY.output, role: 'text' };
}

function cacheReadCell(view: StatusView): Cell {
    const text = `cache r ${formatTokens(view.step.totals.cacheRead)}`;
    return { text, priority: PRIORITY.cacheRead, role: 'info' };
}

function cacheLifetime(view: StatusView): string | null {
    const usage = view.step.last ?? view.step.totals;
    if (usage.cacheWrite1h > 0) {
        return '1h';
    }
    if (usage.cacheWrite5m > 0) {
        return '5m';
    }
    return null;
}

function cacheWriteCell(view: StatusView): Cell {
    const { cacheWrite5m, cacheWrite1h } = view.step.totals;
    let text = `cache w ${formatTokens(cacheWrite5m + cacheWrite1h)}`;
    const lifetime = cacheLifetime(view);
    if (lifetime !== null) {
        text += `@${lifetime}`;
    }
    return { text, priority: PRIORITY.cacheWrite, role: 'note' };
}

function requestsCell(view: StatusView): Cell {
    const text = `req ${String(view.step.requestCount)}`;
    return { text, priority: PRIORITY.requests, role: 'dim' };
}

function sharePercent(view: StatusView): string {
    const { apiMs } = view.step;
    const wall = view.turn.totalWallMs;
    if (wall <= 0) {
        return '';
    }
    return ` (${formatPercent((apiMs / wall) * PERCENT)})`;
}

function timeCell(view: StatusView): Cell {
    const api = formatDuration(view.step.apiMs);
    const wall = formatDuration(view.turn.totalWallMs);
    const text = `api ${api} / wall ${wall}${sharePercent(view)}`;
    return { text, priority: PRIORITY.time, role: 'dim' };
}

function linesCell(view: StatusView): Cell | null {
    const { linesAdded, linesRemoved } = view.measure;
    if (linesAdded === null || linesRemoved === null) {
        return null;
    }
    const text = `lines +${String(linesAdded)} -${String(linesRemoved)}`;
    return { text, priority: PRIORITY.lines, role: 'text' };
}

function nameCell(view: StatusView): Cell | null {
    const { sessionName } = view.session;
    if (sessionName === null || sessionName === '') {
        return null;
    }
    return {
        text: `session ${sessionName}`,
        priority: PRIORITY.name,
        role: 'accent',
    };
}

function solo(cell: Cell | null, priority: number): Group[] {
    if (cell === null) {
        return [];
    }
    return [{ cells: [cell], priority }];
}

export function buildTokensRow(view: StatusView, columns: number): Cell[] {
    const groups: Group[] = [
        {
            cells: [
                inputCell(view),
                cacheReadCell(view),
                cacheWriteCell(view),
                outputCell(view),
            ],
            priority: GROUP_PRIORITY.tokens,
        },
        ...solo(requestsCell(view), GROUP_PRIORITY.requests),
        ...solo(timeCell(view), GROUP_PRIORITY.time),
        ...solo(linesCell(view), GROUP_PRIORITY.lines),
        ...solo(nameCell(view), GROUP_PRIORITY.name),
    ];
    return labelledRow(LABEL, groups, columns);
}
