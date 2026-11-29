/**
 * Named hues: every theme defines all of them, the key ten stay distinct,
 * and mixing is an even per-channel average.
 */
import { describe, expect, test } from 'claude-code/testing';
import { HUE_NAMES, mixColors } from '../src/palette/hues';
import {
    COLOR_ROLES,
    THEME_IDS,
    THEME_SPECS,
    resolveTheme,
} from '../src/palette/themes';

const HEX_COLOR = /^#[0-9a-f]{6}$/;
const KEY_HUES = [
    'blue',
    'cyan',
    'teal',
    'amber',
    'orange',
    'green',
    'violet',
    'fuchsia',
    'pink',
    'gold',
] as const;

describe('named hues', () => {
    test('every theme defines all 24 named hues as hex colours', () => {
        expect(HUE_NAMES).toHaveLength(24);
        for (const id of THEME_IDS) {
            const theme = resolveTheme(id);
            for (const hue of HUE_NAMES) {
                expect(theme.colors[hue]).toMatch(HEX_COLOR);
            }
        }
    });

    test('ten key hues are distinct and none equals the background', () => {
        for (const id of THEME_IDS) {
            const theme = resolveTheme(id);
            const key = KEY_HUES.map((hue) => theme.colors[hue]);
            expect(new Set(key).size).toBe(KEY_HUES.length);
            for (const hue of HUE_NAMES) {
                expect(theme.colors[hue]).not.toBe(theme.background);
            }
        }
    });

    test('every theme is one spec with twelve hex hue seeds', () => {
        expect(THEME_SPECS.map((spec) => spec.id)).toEqual([...THEME_IDS]);
        for (const spec of THEME_SPECS) {
            const seeds = Object.values(spec.seed);
            expect(seeds).toHaveLength(12);
            for (const seed of seeds) {
                expect(seed).toMatch(HEX_COLOR);
            }
            expect(spec.background).toMatch(HEX_COLOR);
        }
    });

    test('hues are part of the colour roles', () => {
        for (const hue of HUE_NAMES) {
            expect(COLOR_ROLES).toContain(hue);
        }
    });

    test('mixColors averages each channel', () => {
        expect(mixColors('#000000', '#ffffff')).toBe('#808080');
        expect(mixColors('#102030', '#305070')).toBe('#203850');
    });
});
