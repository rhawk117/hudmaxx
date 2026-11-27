/**
 * Identity row: a hand-built view, checked at four widths.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { StatusView } from '../src/surfaces/statusline';
import { buildIdentityRow } from '../src/surfaces/statusline/row_identity';

const SEPARATOR = '  ';
const NARROW = 80;

function makeView(): StatusView {
    return {
        session: {
            ...defaults.session,
            version: '2.1.332',
            model: 'claude-sonnet-5-5',
            isFastMode: true,
        },
        turn: defaults.turn,
        step: { ...defaults.step, effort: 'high', isThinking: true },
        measure: defaults.measure,
        git: {
            branch: 'feat/proof-of-concept',
            ahead: 2,
            isDirty: true,
            prState: 'APPROVED',
        },
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: 'unicode',
        now: 0,
    };
}

function rowText(view: StatusView, columns: number): string {
    return buildIdentityRow(view, columns)
        .map((cell) => cell.text)
        .join(SEPARATOR);
}

describe('buildIdentityRow', () => {
    test('shows every part at 200 columns', () => {
        const text = rowText(makeView(), 200);
        expect(text).toContain('claude-sonnet-5-5');
        expect(text).toContain('feat/proof-of-concept↑2*');
        expect(text).toContain('high');
        expect(text).toContain('think on');
        expect(text).toContain('fast');
        expect(text).toContain('approved');
        expect(text).toContain('v2.1.332');
    });

    test('fits 80, 110, 144 and 200 columns', () => {
        for (const columns of [80, 110, 144, 200]) {
            const text = rowText(makeView(), columns);
            expect(displayWidth(text)).toBeLessThanOrEqual(columns);
            expect(text).toContain('claude-sonnet-5-5');
        }
    });

    test('drops the lowest priority parts first at 80 columns', () => {
        const text = rowText(makeView(), NARROW);
        expect(text).not.toContain('v2.1.332');
        expect(text).toContain('feat/proof-of-concept');
    });

    test('drops missing facts without printing null or undefined', () => {
        const view: StatusView = {
            ...makeView(),
            session: { ...defaults.session },
            step: { ...defaults.step },
            git: { ...defaults.git },
        };
        const text = rowText(view, 200);
        expect(text).toBe('think off');
        expect(text).not.toMatch(/null|undefined|NaN/);
    });

    test('shows fast mode only when on', () => {
        const view: StatusView = {
            ...makeView(),
            session: { ...makeView().session, isFastMode: false },
        };
        expect(rowText(view, 200)).not.toContain('fast');
    });
});
