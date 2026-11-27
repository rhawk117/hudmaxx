/**
 * Cache tab: a first row with the lifetime, time left (or cold), hit
 * percent, rebuilds and tokens written, then one row per recent request of
 * the primary agent, newest at the bottom, with tokens read and written and
 * hit or miss with the cause of the miss. Pure: the view comes in, rows of
 * cells go out; a missing fact drops its cell.
 */
import type { RequestSample } from '../../adapter/state';
import type { ColorRole } from '../../palette/themes';
import {
    formatClock,
    formatDuration,
    formatPercent,
    formatTokens,
} from '../../render/format';
import { fitSegments } from '../../render/layout';
import type { Cell } from '../../render/layout';
import { padEnd, truncate } from '../../render/width';
import { summarizeCache } from '../../signals/cache';
import type { CacheMiss, CacheView } from '../../signals/cache';

import type { PaneView, TabBuilder } from './index';

const GAP = ' ';
const TAB_LABEL = 'cache';
const COLD = 'cold';
const HIT = 'hit';
const MISS = 'miss';
const TIME_WIDTH = 8;
const MODEL_WIDTH = 14;

const LABEL_PRIORITY = 6;
const LEFT_PRIORITY = 5;
const HIT_PRIORITY = 4;
const WRITTEN_PRIORITY = 3;
const REBUILD_PRIORITY = 2;
const LIFETIME_PRIORITY = 1;

const OUTCOME_PRIORITY = 5;
const READ_PRIORITY = 4;
const WRITE_PRIORITY = 3;
const TIME_PRIORITY = 2;
const MODEL_PRIORITY = 1;

function cell(text: string, priority: number, role: ColorRole): Cell {
    return { text, priority, role };
}

function withGaps(cells: readonly Cell[]): Cell[] {
    return cells.flatMap((entry, index) => {
        if (index === 0) {
            return [entry];
        }
        return [cell(GAP, 0, 'dim'), entry];
    });
}

function fitRow(cells: readonly Cell[], columns: number): Cell[] {
    return withGaps(fitSegments(cells, columns, GAP));
}

function timeLeftCell(summary: CacheView): Cell | null {
    if (summary.msLeft === null) {
        return null;
    }
    if (summary.msLeft === 0) {
        return cell(COLD, LEFT_PRIORITY, 'bad');
    }
    return cell(`${formatDuration(summary.msLeft)} left`, LEFT_PRIORITY, 'ok');
}

function summaryCells(summary: CacheView): Cell[] {
    const cells = [cell(TAB_LABEL, LABEL_PRIORITY, 'accent')];
    if (summary.ttlMs !== null) {
        cells.push(
            cell(
                `ttl ${formatDuration(summary.ttlMs)}`,
                LIFETIME_PRIORITY,
                'dim',
            ),
        );
    }
    const left = timeLeftCell(summary);
    if (left !== null) {
        cells.push(left);
    }
    if (summary.hitPercent !== null) {
        cells.push(
            cell(
                `${formatPercent(summary.hitPercent)} hit`,
                HIT_PRIORITY,
                'text',
            ),
        );
    }
    cells.push(
        cell(`${String(summary.rebuilds)} rebuilds`, REBUILD_PRIORITY, 'text'),
        cell(
            `${formatTokens(summary.tokensWritten)} written`,
            WRITTEN_PRIORITY,
            'text',
        ),
    );
    return cells;
}

function outcomeCell(
    request: RequestSample,
    misses: readonly CacheMiss[],
): Cell | null {
    const miss = misses.find((entry) => entry.at === request.at);
    if (miss !== undefined) {
        return cell(`${MISS} ${miss.cause}`, OUTCOME_PRIORITY, 'bad');
    }
    if (request.cacheRead > 0) {
        return cell(HIT, OUTCOME_PRIORITY, 'ok');
    }
    return null;
}

function requestCells(
    request: RequestSample,
    misses: readonly CacheMiss[],
): Cell[] {
    const cells = [
        cell(padEnd(formatClock(request.at), TIME_WIDTH), TIME_PRIORITY, 'dim'),
    ];
    if (request.model !== null) {
        const model = truncate(request.model, MODEL_WIDTH);
        cells.push(cell(padEnd(model, MODEL_WIDTH), MODEL_PRIORITY, 'text'));
    }
    cells.push(
        cell(`read ${formatTokens(request.cacheRead)}`, READ_PRIORITY, 'text'),
        cell(
            `write ${formatTokens(request.cacheWrite5m + request.cacheWrite1h)}`,
            WRITE_PRIORITY,
            'text',
        ),
    );
    const outcome = outcomeCell(request, misses);
    if (outcome !== null) {
        cells.push(outcome);
    }
    return cells;
}

export function cacheRows(
    view: PaneView,
    columns: number,
    maxRows: number,
): Cell[][] {
    if (maxRows <= 0 || columns <= 0) {
        return [];
    }
    const summary = summarizeCache(view.step.requests, view.now);
    const own = view.step.requests.filter(
        (request) => request.agentId === null,
    );
    const rows = own.map((request) =>
        fitRow(requestCells(request, summary.misses), columns),
    );
    const header = fitRow(summaryCells(summary), columns);
    return [header, ...rows.slice(-(maxRows - 1))].slice(0, maxRows);
}

export const cacheTab: TabBuilder = cacheRows;
