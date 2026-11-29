/**
 * Agent faces: shape by model, mood and hue by context use.
 */
import { describe, expect, test } from 'claude-code/testing';
import { agentIdentity, faceFor } from '../src/palette/faces';
import { displayWidth } from '../src/render/width';

describe('faceFor', () => {
    test('picks the shape by model substring, case-insensitive', () => {
        expect(faceFor('claude-haiku-4-5', 10, 'nerd').icon).toBe('\u{F171A}');
        expect(faceFor('Claude-SONNET-5', 10, 'nerd').icon).toBe('\u{F1719}');
        expect(faceFor('claude-opus-4', 10, 'nerd').icon).toBe('\u{F0C71}');
        expect(faceFor('fable', 10, 'nerd').icon).toBe('\u{F01F5}');
        expect(faceFor('something-else', 10, 'nerd').icon).toBe('\u{F01F5}');
    });

    test('mood and hue follow context use', () => {
        const cases: Array<[number, string, string]> = [
            [0, '\u{F0C71}', 'blue'],
            [49.9, '\u{F0C71}', 'blue'],
            [50, '\u{F0C68}', 'green'],
            [70, '\u{F0C74}', 'amber'],
            [85, '\u{F0C69}', 'red'],
            [95, '\u{F0C6E}', 'pink'],
            [100, '\u{F0C6E}', 'pink'],
        ];
        for (const [percent, icon, hue] of cases) {
            expect(faceFor('opus', percent, 'nerd')).toEqual({ icon, hue });
        }
    });

    test('an unknown context gives the happy step', () => {
        expect(faceFor('haiku', null, 'nerd')).toEqual({
            icon: '\u{F171A}',
            hue: 'blue',
        });
        expect(faceFor('haiku', Number.NaN, 'unicode').icon).toBe('\u263A');
    });

    test('unicode set is happy below 85 and sad from 85 in the same hues', () => {
        expect(faceFor('opus', 84, 'unicode')).toEqual({
            icon: '\u263A',
            hue: 'amber',
        });
        expect(faceFor('opus', 85, 'unicode')).toEqual({
            icon: '\u2639',
            hue: 'red',
        });
        expect(faceFor('opus', 99, 'unicode')).toEqual({
            icon: '\u2639',
            hue: 'pink',
        });
    });

    test('every face measures one cell', () => {
        for (const set of ['unicode', 'nerd'] as const) {
            for (const model of ['haiku', 'sonnet', 'opus', 'fable']) {
                for (const percent of [null, 10, 60, 80, 90, 99]) {
                    const { icon } = faceFor(model, percent, set);
                    expect(displayWidth(icon)).toBe(1);
                }
            }
        }
    });
});

describe('agentIdentity', () => {
    const agent = {
        model: 'claude-haiku-4-5',
        type: 'Explore',
        name: 'mightymodels:triage:code-scout',
        contextPercent: 42,
    };

    test('splits the name at its last plugin separator', () => {
        const id = agentIdentity(agent, 'nerd');
        expect(id.prefix).toBe('mightymodels:triage:');
        expect(id.base).toBe('code-scout');
        expect(id.barRole).toBe('agentExplore');
        expect(id.face).toEqual(faceFor('claude-haiku-4-5', 42, 'nerd'));
    });

    test('an empty name falls back to the type', () => {
        const id = agentIdentity({ ...agent, name: '' }, 'unicode');
        expect(id.prefix).toBe('');
        expect(id.base).toBe('Explore');
    });
});
