/**
 * Context row: a hand-built view, checked at four widths.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { StatusView } from '../src/surfaces/statusline';
import { buildContextRow } from '../src/surfaces/statusline/row_context';

const SEPARATOR = '  ';

function makeView(): StatusView {
    return {
        session: defaults.session,
        turn: defaults.turn,
        step: defaults.step,
        measure: {
            ...defaults.measure,
            contextTokens: 100_000,
            contextWindow: 200_000,
            contextPercent: 50,
            samples: {
                ...defaults.measure.samples,
                context: [40_000, 60_000, 80_000, 100_000],
            },
        },
        git: defaults.git,
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: 'unicode',
        now: 0,
    };
}

function rowText(view: StatusView, columns: number): string {
    return buildContextRow(view, columns)
        .map((cell) => cell.text)
        .join(SEPARATOR);
}

describe('buildContextRow', () => {
    test('shows every part at 200 columns', () => {
        const text = rowText(makeView(), 200);
        expect(text).toContain('ctx ');
        expect(text).toContain('50%');
        expect(text).toContain('+20k/turn');
        expect(text).toContain('~4 turns to compact');
    });

    test('fits 80, 110, 144 and 200 columns', () => {
        for (const columns of [80, 110, 144, 200]) {
            const text = rowText(makeView(), columns);
            expect(displayWidth(text)).toBeLessThanOrEqual(columns);
            expect(text).toContain('50%');
        }
    });

    test('drops missing facts without printing null or undefined', () => {
        const view: StatusView = { ...makeView(), measure: defaults.measure };
        const text = rowText(view, 200);
        expect(text).not.toMatch(/null|undefined|NaN/);
        expect(text).not.toContain('%');
        expect(text).not.toContain('turn');
    });
});
