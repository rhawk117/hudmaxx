/**
 * Status line row 2: token split, requests, API against wall time, lines
 * changed and session name. Pure: everything arrives in the view, and a fact
 * that is missing drops its cell.
 */
import { formatDuration, formatTokens } from '../../render/format';
import { fitSegments } from '../../render/layout';
import type { Cell } from '../../render/layout';

import type { StatusView } from './index';

const SEPARATOR = '  ';

const PRIORITY = {
    input: 8,
    output: 7,
    cacheRead: 6,
    cacheWrite: 5,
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
    const text = `read ${formatTokens(view.step.totals.cacheRead)}`;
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
    let text = `write ${formatTokens(cacheWrite5m + cacheWrite1h)}`;
    const lifetime = cacheLifetime(view);
    if (lifetime !== null) {
        text += ` ${lifetime}`;
    }
    return { text, priority: PRIORITY.cacheWrite, role: 'note' };
}

function requestsCell(view: StatusView): Cell {
    const text = `${String(view.step.requestCount)} req`;
    return { text, priority: PRIORITY.requests, role: 'dim' };
}

function timeCell(view: StatusView): Cell {
    const api = formatDuration(view.step.apiMs);
    const wall = formatDuration(view.turn.totalWallMs);
    return { text: `api ${api}/${wall}`, priority: PRIORITY.time, role: 'dim' };
}

function linesCell(view: StatusView): Cell | null {
    const { linesAdded, linesRemoved } = view.measure;
    if (linesAdded === null || linesRemoved === null) {
        return null;
    }
    const text = `+${String(linesAdded)} -${String(linesRemoved)}`;
    return { text, priority: PRIORITY.lines, role: 'text' };
}

function nameCell(view: StatusView): Cell | null {
    const { sessionName } = view.session;
    if (sessionName === null || sessionName === '') {
        return null;
    }
    return { text: sessionName, priority: PRIORITY.name, role: 'accent' };
}

export function buildTokensRow(view: StatusView, columns: number): Cell[] {
    const cells = [
        inputCell(view),
        cacheReadCell(view),
        cacheWriteCell(view),
        outputCell(view),
        requestsCell(view),
        timeCell(view),
        linesCell(view),
        nameCell(view),
    ].filter((cell): cell is Cell => cell !== null);
    return fitSegments(cells, columns, SEPARATOR);
}
