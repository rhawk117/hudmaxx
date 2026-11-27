/**
 * Theme registry: every theme defines every role, and unknown ids fall back.
 */
import { describe, expect, test } from 'claude-code/testing';
import {
    COLOR_ROLES,
    DEFAULT_THEME_ID,
    THEME_IDS,
    resolveTheme,
} from '../src/palette/themes';

const HEX_COLOR = /^#[0-9a-f]{6}$/;

describe('theme registry', () => {
    test('lists the six themes', () => {
        expect(THEME_IDS).toEqual([
            'tokyo-night',
            'catppuccin-mocha',
            'gruvbox-dark',
            'nord',
            'dracula',
            'solarized-light',
        ]);
    });

    test('every theme defines a hex color for every role', () => {
        for (const id of THEME_IDS) {
            const theme = resolveTheme(id);
            expect(theme.id).toBe(id);
            for (const role of COLOR_ROLES) {
                expect(theme.colors[role]).toMatch(HEX_COLOR);
            }
        }
    });

    test('an unknown theme name returns the default theme', () => {
        expect(resolveTheme('no-such-theme').id).toBe(DEFAULT_THEME_ID);
    });
});
