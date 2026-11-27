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
            baselineCostUsd: 0,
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
        .join('');
}

describe('buildUsageRow', () => {
    test('reads as the label and three groups at 200 columns', () => {
        const text = rowText(makeView(), 200);
        expect(text.startsWith('limits  ')).toBe(true);
        expect(text).toMatch(/5h \S+ 40%/);
        expect(text).toMatch(/pace \d\.\d× · → /);
        expect(text).toMatch(/7d \S+ 20% · → /);
        expect(text).toContain('$/turn');
        expect(text).toContain('API-eq');
        expect(text).toContain('/h');
        expect(text).not.toContain('n/a');
    });

    test('labels the row dim in the label column', () => {
        const [label] = buildUsageRow(makeView(), 200);
        expect(label?.role).toBe('dim');
        expect(label?.text).toBe('limits  ');
    });

    test('fits 80, 110, 144 and 200 columns with both percentages', () => {
        for (const columns of [80, 110, 144, 200]) {
            const text = rowText(makeView(), columns);
            expect(displayWidth(text)).toBeLessThanOrEqual(columns);
            expect(text).toMatch(/5h \S+ 40%/);
            expect(text).toMatch(/7d \S+ 20%/);
        }
    });

    test('drops $/h, then $/turn, then pace, then reset times', () => {
        const view = makeView();
        const texts = [200, 135, 110, 95, 80].map((columns) =>
            rowText(view, columns),
        );
        for (const text of texts) {
            if (/\$[\d.]+\/h/.test(text)) {
                expect(text).toContain('$/turn');
            }
            if (text.includes('$/turn')) {
                expect(text).toContain('pace');
            }
            if (text.includes('pace')) {
                expect(text).toContain('→');
            }
        }
        const last = texts.at(-1) ?? '';
        expect(last).not.toContain('pace');
        expect(last).not.toContain('$/turn');
    });

    test('shows n/a for a window the session does not report', () => {
        const view = makeView();
        view.measure = {
            ...view.measure,
            limits: view.measure.limits.slice(1),
        };
        const text = rowText(view, 200);
        expect(text).toContain('5h n/a');
        expect(text).toMatch(/7d \S+ 20%/);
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
        expect(text).toContain(`$/turn ${sparkline([0.02, 0.03], 8)} ≈`);
    });

    test('divides the session cost by the turns when the baseline is 0', () => {
        const view = makeView();
        view.step = {
            ...view.step,
            requests: Array.from({ length: 50 }, () => REQUEST),
        };
        view.measure = { ...view.measure, costUsd: 60, baselineCostUsd: 0 };
        const text = rowText(view, 200);
        expect(text).toContain('≈$30.00 API-eq');
        expect(text).toContain('$30.00/h');
    });

    test('measures $/turn from the cost above the first reading', () => {
        const view = makeView();
        view.measure = { ...view.measure, costUsd: 102, baselineCostUsd: 100 };
        const text = rowText(view, 200);
        expect(text).toContain('≈$1.00 API-eq');
    });

    test('leaves $/turn out when no baseline was taken', () => {
        const view = makeView();
        view.measure = { ...view.measure, costUsd: 5, baselineCostUsd: null };
        const text = rowText(view, 200);
        expect(text).not.toContain('$/turn');
        expect(text).toContain('/h');
    });
});
