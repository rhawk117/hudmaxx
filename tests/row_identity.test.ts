/**
 * Identity row: a hand-built view, checked at four widths.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { LABEL_WIDTH } from '../src/render/groups';
import { displayWidth } from '../src/render/width';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { StatusView } from '../src/surfaces/statusline';
import { buildIdentityRow } from '../src/surfaces/statusline/row_identity';

const WIDTHS = [200, 144, 110, 80];
const DROP_ORDER = [
    'v2.1.332',
    'fast on',
    'PR ',
    'claude-sonnet-5-5',
    'thinking on',
];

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
            changed: 3,
            untracked: 1,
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
        .join('');
}

describe('buildIdentityRow', () => {
    test('starts with the dim model label', () => {
        const [label] = buildIdentityRow(makeView(), 200);
        expect(label?.text.trim()).toBe('model');
        expect(label?.role).toBe('dim');
        expect(displayWidth(label?.text ?? '')).toBe(LABEL_WIDTH);
    });

    test('reads as three spaced groups at 200 columns', () => {
        const text = rowText(makeView(), 200);
        const groups = text.slice(LABEL_WIDTH).split('   ');
        expect(groups).toHaveLength(3);
        expect(groups[0]).toBe(
            '◆ Sonnet 5.5 · claude-sonnet-5-5 · effort high · thinking on · fast on · v2.1.332',
        );
        expect(groups[1]).toBe('⎇ feat/proof-of-concept · ↑2 · ~3 · +1');
        expect(groups[2]).toBe('PR ✓ approved');
    });

    test('fits every width and keeps name, effort and branch', () => {
        for (const columns of WIDTHS) {
            const text = rowText(makeView(), columns);
            expect(displayWidth(text)).toBeLessThanOrEqual(columns);
            expect(text).toContain('Sonnet 5.5');
            expect(text).toContain('effort high');
            expect(text).toContain('feat/proof-of-concept');
        }
    });

    test('drops version, fast, pull request, id, thinking in that order', () => {
        for (const columns of WIDTHS) {
            const text = rowText(makeView(), columns);
            const present = DROP_ORDER.map((fact) => text.includes(fact));
            const firstKept = present.indexOf(true);
            const kept = firstKept === -1 ? [] : present.slice(firstKept);
            expect(kept.every(Boolean)).toBe(true);
        }
        expect(rowText(makeView(), 200)).toContain('v2.1.332');
        expect(rowText(makeView(), 80)).not.toContain('v2.1.332');
        expect(rowText(makeView(), 80)).not.toContain('PR ');
    });

    test('drops untracked, changed, ahead after thinking, branch last', () => {
        const row = (columns: number): string => rowText(makeView(), columns);
        const widths = [200, 144, 110, 80, 60, 50, 40, 30];
        const marks = ['+1', '~3', '↑2', '⎇ feat/proof-of-concept'];
        for (const columns of widths) {
            const present = marks.map((mark) => row(columns).includes(mark));
            const firstKept = present.indexOf(true);
            const kept = firstKept === -1 ? [] : present.slice(firstKept);
            expect(kept.every(Boolean)).toBe(true);
        }
        expect(row(80)).toContain('⎇ feat/proof-of-concept');
    });

    test('leaves out a zero or null count and uses the nerd branch mark', () => {
        const git = { ...makeView().git, changed: 0, untracked: null };
        const text = rowText({ ...makeView(), git, glyphs: 'nerd' }, 200);
        expect(text).not.toMatch(/[~+]\d/);
        expect(text).toContain('\ue0a0 feat/proof-of-concept');
    });

    test('drops missing facts without printing null or undefined', () => {
        const view: StatusView = {
            ...makeView(),
            session: { ...defaults.session },
            step: { ...defaults.step },
            git: { ...defaults.git },
        };
        const text = rowText(view, 200);
        expect(text.slice(LABEL_WIDTH)).toBe('thinking off');
        expect(text).not.toMatch(/null|undefined|NaN/);
    });

    test('shows fast mode off and drops it when unknown', () => {
        const session = { ...makeView().session, isFastMode: false };
        expect(rowText({ ...makeView(), session }, 200)).toContain('fast off');
        const unknown = { ...makeView().session, isFastMode: null };
        const view = { ...makeView(), session: unknown };
        expect(rowText(view, 200)).not.toContain('fast');
    });
});
