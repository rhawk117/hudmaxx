/**
 * Model row: a hand-built view, groups read as text and checked by colour.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { StatusView } from '../src/surfaces/statusline/view';
import type { Group } from '../src/surfaces/statusline/grid';
import { buildIdentityRow } from '../src/surfaces/statusline/row_identity';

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
            branch: 'feat/hud',
            ahead: 2,
            isDirty: true,
            changed: 3,
            untracked: 1,
            prState: 'REVIEW_REQUIRED',
            prNumber: 41,
            prCheckedAt: null,
        },
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: 'unicode',
        now: 0,
    };
}

function groupText(group: Group | undefined): string {
    return (group ?? []).map((cell) => cell.text).join('');
}

function roleOf(group: Group | undefined, text: string): string | undefined {
    return group?.find((cell) => cell.text.includes(text))?.role;
}

describe('buildIdentityRow', () => {
    test('holds the model, git, review and detail groups in order', () => {
        const groups = buildIdentityRow(makeView());
        expect(groups.map((item) => groupText(item))).toEqual([
            '◆ Sonnet 5.5 · high · thinking on',
            '⎇ feat/hud ↑2 ~3 +1',
            'PR #41 … review pending',
            'claude-sonnet-5-5 · fast on · v2.1.332',
        ]);
    });

    test('colours the name accent, effort info and branch ok', () => {
        const [model, git, review] = buildIdentityRow(makeView());
        expect(roleOf(model, 'Sonnet')).toBe('accent');
        expect(roleOf(model, 'high')).toBe('info');
        expect(roleOf(model, 'thinking')).toBe('dim');
        expect(roleOf(git, 'feat/hud')).toBe('ok');
        expect(roleOf(review, 'PR')).toBe('dim');
    });

    test('draws the model name bold and nothing else bold', () => {
        const groups = buildIdentityRow(makeView());
        const bold = groups.flat().filter((cell) => cell.bold === true);
        expect(bold.map((cell) => cell.text)).toEqual(['◆ Sonnet 5.5']);
    });

    test('shows the review state alone when there is no pull request number', () => {
        const view = makeView();
        const bare = { ...view, git: { ...view.git, prNumber: null } };
        expect(groupText(buildIdentityRow(bare)[2])).toBe(
            'PR … review pending',
        );
    });

    test('colours the review mark by the review state', () => {
        const view = makeView();
        const approved = { ...view, git: { ...view.git, prState: 'APPROVED' } };
        const changes = {
            ...view,
            git: { ...view.git, prState: 'CHANGES_REQUESTED' },
        };
        expect(roleOf(buildIdentityRow(approved)[2], '✓')).toBe('ok');
        expect(roleOf(buildIdentityRow(changes)[2], '✕')).toBe('bad');
        expect(roleOf(buildIdentityRow(makeView())[2], '…')).toBe('warn');
    });

    test('uses the nerd branch mark and leaves out zero counts', () => {
        const git = { ...makeView().git, changed: 0, untracked: null };
        const view = { ...makeView(), git, glyphs: 'nerd' as const };
        const text = groupText(buildIdentityRow(view)[1]);
        expect(text).toBe('\u{F418} feat/hud ↑2');
    });

    test('leaves out missing facts without printing null or undefined', () => {
        const view: StatusView = {
            ...makeView(),
            session: { ...defaults.session },
            step: { ...defaults.step },
            git: { ...defaults.git },
        };
        const groups = buildIdentityRow(view);
        expect(groups.map((item) => groupText(item))).toEqual([
            'thinking off',
            '',
            '',
            '',
        ]);
        expect(groups.map((item) => groupText(item)).join('')).not.toMatch(
            /null|undefined|NaN/,
        );
    });

    test('shows fast mode off and leaves it out when unknown', () => {
        const session = { ...makeView().session, isFastMode: false };
        const off = groupText(buildIdentityRow({ ...makeView(), session })[3]);
        expect(off).toContain('fast off');
        const unknown = { ...session, isFastMode: null };
        const none = groupText(
            buildIdentityRow({ ...makeView(), session: unknown })[3],
        );
        expect(none).not.toContain('fast');
    });
});
