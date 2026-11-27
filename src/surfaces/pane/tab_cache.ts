/**
 * Cache tab: a first row with the lifetime, time left (or cold), hit
 * percent, rebuilds and tokens written, then one row per recent request of
 * the primary agent, newest at the bottom, with tokens read and written and
 * hit or miss with the cause of the miss. Pure: the view comes in, rows of
 * cells go out; a missing fact drops its cell.
 */
import type { RequestSample } from '../../adapter/state';
import { MARKS } from '../../palette/glyphs';
import type { ColorRole } from '../../palette/themes';
import {
    formatClock,
    formatDuration,
    formatPercent,
    formatTokens,
} from '../../render/format';
import { fitSegments } from '../../render/layout';
import type { Cell } from '../../render/layout';
import { displayWidth, padEnd, truncate } from '../../render/width';
import { summarizeCache } from '../../signals/cache';
import type { CacheMiss, CacheView } from '../../signals/cache';

import type { PaneView, TabBuilder } from './index';

const GAP = '   ';
const FACT_SEPARATOR = ` ${MARKS.dot} `;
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

function withSeparator(cells: readonly Cell[], separator: string): Cell[] {
    return cells.flatMap((entry, index) => {
        if (index === 0) {
            return [entry];
        }
        return [cell(separator, 0, 'dim'), entry];
    });
}

function fitRow(cells: readonly Cell[], columns: number): Cell[] {
    return withSeparator(fitSegments(cells, columns, GAP), GAP);
}

function fitSummary(
    label: Cell,
    facts: readonly Cell[],
    columns: number,
): Cell[] {
    const room = columns - displayWidth(label.text) - GAP.length;
    const kept = fitSegments(facts, room, FACT_SEPARATOR);
    if (kept.length === 0) {
        return fitSegments([label], columns, GAP);
    }
    return [label, cell(GAP, 0, 'dim'), ...withSeparator(kept, FACT_SEPARATOR)];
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

function summaryFacts(summary: CacheView): Cell[] {
    const cells: Cell[] = [];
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

interface Widths {
    read: number;
    write: number;
}

function readText(request: RequestSample): string {
    return `read ${formatTokens(request.cacheRead)}`;
}

function writeText(request: RequestSample): string {
    return `write ${formatTokens(request.cacheWrite5m + request.cacheWrite1h)}`;
}

function columnWidths(requests: readonly RequestSample[]): Widths {
    const widths: Widths = { read: 0, write: 0 };
    for (const request of requests) {
        widths.read = Math.max(widths.read, displayWidth(readText(request)));
        widths.write = Math.max(widths.write, displayWidth(writeText(request)));
    }
    return widths;
}

function requestCells(
    request: RequestSample,
    misses: readonly CacheMiss[],
    widths: Widths,
): Cell[] {
    const cells = [
        cell(padEnd(formatClock(request.at), TIME_WIDTH), TIME_PRIORITY, 'dim'),
    ];
    if (request.model !== null) {
        const model = truncate(request.model, MODEL_WIDTH);
        cells.push(cell(padEnd(model, MODEL_WIDTH), MODEL_PRIORITY, 'text'));
    }
    cells.push(
        cell(padEnd(readText(request), widths.read), READ_PRIORITY, 'text'),
        cell(padEnd(writeText(request), widths.write), WRITE_PRIORITY, 'text'),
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
    const widths = columnWidths(own);
    const rows = own.map((request) =>
        fitRow(requestCells(request, summary.misses, widths), columns),
    );
    const label = cell(TAB_LABEL, LABEL_PRIORITY, 'accent');
    const header = fitSummary(label, summaryFacts(summary), columns);
    return [header, ...rows.slice(-(maxRows - 1))].slice(0, maxRows);
}

export const cacheTab: TabBuilder = cacheRows;
