/**
 * Usage row: a hand-built view, checked at four widths.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { sparkline } from '../src/render/spark';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { StatusView } from '../src/surfaces/statusline';
import { buildUsageRow } from '../src/surfaces/statusline/row_usage';

const SEPARATOR = '  ';
const HOUR_MS = 3_600_000;
const NOW = 1_800_000_000_000;

const USAGE = {
    input: 1_000_000,
    cacheRead: 0,
    cacheWrite5m: 0,
    cacheWrite1h: 0,
    output: 100_000,
};

const REQUEST = {
    ...USAGE,
    at: NOW,
    model: 'claude-sonnet-4-6',
    apiMs: 100,
    agentId: null,
};

function makeView(): StatusView {
    return {
        session: { ...defaults.session, startedAt: NOW - 2 * HOUR_MS },
        turn: { ...defaults.turn, number: 2 },
        step: { ...defaults.step, requests: [REQUEST, REQUEST] },
        measure: {
            ...defaults.measure,
            limits: [
                {
                    kind: 'five_hour',
                    percentUsed: 40,
                    resetsAt: NOW + 2 * HOUR_MS,
                },
                {
                    kind: 'seven_day',
                    percentUsed: 20,
                    resetsAt: NOW + 80 * HOUR_MS,
                },
            ],
            samples: {
                context: [],
                cost: [],
                fiveHour: [10, 20, 40],
                sevenDay: [5, 10, 20],
            },
        },
        git: defaults.git,
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: 'unicode',
        now: NOW,
    };
}

function rowText(view: StatusView, columns: number): string {
    return buildUsageRow(view, columns)
        .map((cell) => cell.text)
        .join(SEPARATOR);
}

describe('buildUsageRow', () => {
    test('shows both windows and both costs at 200 columns', () => {
        const text = rowText(makeView(), 200);
        expect(text).toContain('5h ');
        expect(text).toContain('7d ');
        expect(text).toMatch(/5h \S+ \d+\.\dx /);
        expect(text).toContain('API-eq');
        expect(text).toContain('/turn');
        expect(text).toContain('/h');
        expect(text).not.toContain('n/a');
    });

    test('fits 80, 110, 144 and 200 columns', () => {
        for (const columns of [80, 110, 144, 200]) {
            const text = rowText(makeView(), columns);
            expect(displayWidth(text)).toBeLessThanOrEqual(columns);
            expect(text).toContain('5h ');
        }
    });

    test('shows n/a for a window the session does not report', () => {
        const view = makeView();
        view.measure = {
            ...view.measure,
            limits: view.measure.limits.slice(1),
        };
        const text = rowText(view, 200);
        expect(text).toContain('5h n/a');
        expect(text).toContain('7d ');
    });

    test('drops missing facts without printing null or undefined', () => {
        const view: StatusView = {
            ...makeView(),
            session: { ...defaults.session },
            step: { ...defaults.step },
            measure: { ...defaults.measure },
        };
        const text = rowText(view, 200);
        expect(text).not.toMatch(/null|undefined|NaN/);
        expect(text).not.toContain('API-eq');
        expect(text).toContain('5h n/a');
    });

    test('draws one cost sparkline point per pair of turn samples', () => {
        const view = makeView();
        view.measure = {
            ...view.measure,
            samples: { ...view.measure.samples, cost: [0.01, 0.03, 0.06] },
        };
        const text = rowText(view, 200);
        expect(text).toContain(`API-eq ${sparkline([0.02, 0.03], 8)} `);
    });

    test('takes cost figures from the session total past the request cap', () => {
        const view = makeView();
        view.step = {
            ...view.step,
            requests: Array.from({ length: 50 }, () => REQUEST),
        };
        view.measure = { ...view.measure, costUsd: 60 };
        const text = rowText(view, 200);
        expect(text).toContain('$30.00/turn');
        expect(text).toContain('$30.00/h');
    });

    test('falls back to the request sum when the session reports no cost', () => {
        const view = makeView();
        view.measure = { ...view.measure, costUsd: null };
        const text = rowText(view, 200);
        expect(text).toContain('$4.50/turn');
    });
});
