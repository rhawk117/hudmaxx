/**
 * Cache tab at 71 and 156 columns: a summary row, then one row per request
 * of the primary agent with a hit, an expired miss and a model-change miss.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import type { RequestSample } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { PaneView } from '../src/surfaces/pane';
import { cacheRows } from '../src/surfaces/pane/tab_cache';

const WIDTHS = [71, 156];
const MINUTE = 60_000;

function request(at: number, patch: Partial<RequestSample>): RequestSample {
    return {
        at,
        model: 'opus',
        apiMs: 100,
        agentId: null,
        input: 10,
        cacheRead: 0,
        cacheWrite5m: 0,
        cacheWrite1h: 0,
        output: 5,
        ...patch,
    };
}

const REQUESTS: RequestSample[] = [
    request(0, { cacheWrite5m: 5000 }),
    request(MINUTE, { cacheRead: 5000 }),
    request(10 * MINUTE, { cacheWrite5m: 5200 }),
    request(11 * MINUTE, { cacheWrite5m: 5200, model: 'sonnet' }),
    request(12 * MINUTE, { agentId: 'sub', cacheRead: 9 }),
];

function viewWith(requests: RequestSample[], now = 12 * MINUTE): PaneView {
    return {
        tools: defaults.tools,
        step: { ...defaults.step, requests },
        agents: defaults.agents,
        measure: defaults.measure,
        pane: defaults.pane,
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: DEFAULT_CONFIG.glyphs,
        now,
    };
}

function lines(view: PaneView, columns: number, maxRows = 20): string[] {
    return cacheRows(view, columns, maxRows).map((row) =>
        row.map((cell) => cell.text).join(''),
    );
}

describe('cacheRows', () => {
    test('no requests gives only the label row', () => {
        for (const columns of WIDTHS) {
            const out = lines(viewWith([]), columns);
            expect(out).toHaveLength(1);
            expect(out[0]).toContain('cache');
            expect(out[0]).not.toMatch(/null|NaN|undefined/);
        }
    });

    test('rows show hit, expired miss and model-change miss', () => {
        for (const columns of WIDTHS) {
            const out = lines(viewWith(REQUESTS), columns);
            expect(out).toHaveLength(5);
            expect(out[0]).toContain('4m00s left');
            expect(out[2]).toContain('hit');
            expect(out[3]).toContain('miss expired');
            expect(out[4]).toContain('miss model-change');
            expect(out[2]).toContain('read 5k');
            expect(out[3]).toContain('write 5.2k');
            for (const line of out) {
                expect(displayWidth(line)).toBeLessThanOrEqual(columns);
            }
        }
    });

    test('a cache past its lifetime reads cold', () => {
        const out = lines(viewWith(REQUESTS, 30 * MINUTE), 156);
        expect(out[0]).toContain('cold');
    });

    test('a miss draws in the bad role and a hit in the ok role', () => {
        const rows = cacheRows(viewWith(REQUESTS), 156, 20);
        expect(rows[2]?.at(-1)?.role).toBe('ok');
        expect(rows[3]?.at(-1)?.role).toBe('bad');
    });

    test('maxRows keeps the header and the newest requests', () => {
        const out = lines(viewWith(REQUESTS), 156, 3);
        expect(out).toHaveLength(3);
        expect(out[2]).toContain('miss model-change');
    });
});
