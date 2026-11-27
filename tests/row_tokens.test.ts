/**
 * Tokens row: a hand-built view, checked at four widths.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { StatusView } from '../src/surfaces/statusline';
import { buildTokensRow } from '../src/surfaces/statusline/row_tokens';

const SEPARATOR = '  ';

const USAGE = {
    input: 1200,
    cacheRead: 45_000,
    cacheWrite5m: 0,
    cacheWrite1h: 3000,
    output: 800,
};

function makeView(): StatusView {
    return {
        session: { ...defaults.session, sessionName: 'poc-run' },
        turn: { ...defaults.turn, totalWallMs: 90_000 },
        step: {
            ...defaults.step,
            requestCount: 7,
            apiMs: 12_000,
            totals: USAGE,
            last: USAGE,
        },
        measure: { ...defaults.measure, linesAdded: 120, linesRemoved: 30 },
        git: defaults.git,
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: 'unicode',
        now: 0,
    };
}

function rowText(view: StatusView, columns: number): string {
    return buildTokensRow(view, columns)
        .map((cell) => cell.text)
        .join(SEPARATOR);
}

describe('buildTokensRow', () => {
    test('shows every part at 200 columns', () => {
        const text = rowText(makeView(), 200);
        expect(text).toContain('in 1.2k');
        expect(text).toContain('read 45k');
        expect(text).toContain('write 3k 1h');
        expect(text).toContain('out 800');
        expect(text).toContain('7 req');
        expect(text).toContain('api 12.0s/1m30s');
        expect(text).toContain('+120 -30');
        expect(text).toContain('poc-run');
    });

    test('fits 80, 110, 144 and 200 columns', () => {
        for (const columns of [80, 110, 144, 200]) {
            const text = rowText(makeView(), columns);
            expect(displayWidth(text)).toBeLessThanOrEqual(columns);
            expect(text).toContain('in 1.2k');
        }
    });

    test('drops missing facts without printing null or undefined', () => {
        const view: StatusView = {
            ...makeView(),
            session: { ...defaults.session },
            measure: { ...defaults.measure },
        };
        const text = rowText(view, 200);
        expect(text).not.toMatch(/null|undefined|NaN/);
        expect(text).not.toContain('+');
        expect(text).not.toContain('poc-run');
    });
});
