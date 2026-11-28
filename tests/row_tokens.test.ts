/**
 * Tokens row: a hand-built view, groups read as text and checked by colour.
 */
import { describe, expect, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { resolveTheme } from '../src/palette/themes';
import { DEFAULT_CONFIG } from '../src/signals/config';
import type { StatusView } from '../src/surfaces/statusline/view';
import type { Group } from '../src/surfaces/statusline/grid';
import { buildTokensRow } from '../src/surfaces/statusline/row_tokens';

const HOUR_MS = 3_600_000;
const USAGE = {
    input: 8500,
    cacheRead: 45_000,
    cacheWrite5m: 0,
    cacheWrite1h: 3000,
    output: 3200,
};

function makeView(): StatusView {
    return {
        session: { ...defaults.session, startedAt: 0 },
        turn: { ...defaults.turn, number: 4, totalWallMs: 90_000 },
        step: {
            ...defaults.step,
            requestCount: 18,
            apiMs: 12_000,
            totals: USAGE,
            last: USAGE,
        },
        measure: {
            ...defaults.measure,
            costUsd: 20,
            baselineCostUsd: 0,
            linesAdded: 156,
            linesRemoved: 23,
        },
        git: defaults.git,
        config: DEFAULT_CONFIG,
        theme: resolveTheme(DEFAULT_CONFIG.theme),
        glyphs: 'unicode',
        now: HOUR_MS,
    };
}

function groupText(group: Group | undefined): string {
    return (group ?? []).map((cell) => cell.text).join('');
}

function roleOf(group: Group | undefined, text: string): string | undefined {
    return group?.find((cell) => cell.text.includes(text))?.role;
}

describe('buildTokensRow', () => {
    test('holds the tokens, cost, lines and time groups in order', () => {
        expect(
            buildTokensRow(makeView()).map((item) => groupText(item)),
        ).toEqual([
            'in 8.5k · out 3.2k · req 18',
            '$5.00/turn · $20.00/h',
            'lines +156 -23',
            'api 12.0s · wall 1m30s (13%)',
        ]);
    });

    test('colours cost ok, added lines ok and removed lines bad', () => {
        const [tokens, cost, lines] = buildTokensRow(makeView());
        expect(roleOf(tokens, 'in')).toBe('dim');
        expect(roleOf(tokens, '8.5k')).toBe('text');
        expect(roleOf(cost, '$5.00')).toBe('ok');
        expect(roleOf(lines, '+156')).toBe('ok');
        expect(roleOf(lines, '-23')).toBe('bad');
    });

    test('leaves out the hourly cost in the first minute of a session', () => {
        const view = { ...makeView(), now: 1000 };
        expect(groupText(buildTokensRow(view)[1])).toBe('$5.00/turn');
    });

    test('leaves out cost and lines when they are unknown', () => {
        const view: StatusView = {
            ...makeView(),
            measure: { ...defaults.measure },
        };
        const groups = buildTokensRow(view);
        expect(groupText(groups[1])).toBe('');
        expect(groupText(groups[2])).toBe('');
        const text = groups.map((item) => groupText(item)).join('');
        expect(text).not.toMatch(/null|undefined|NaN/);
    });
});
