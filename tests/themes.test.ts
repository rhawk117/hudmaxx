/**
 * Theme registry: every theme defines every role, and unknown ids fall back.
 */
import { describe, expect, test } from 'claude-code/testing';
import {
    COLOR_ROLES,
    DEFAULT_THEME_ID,
    SYNTAX_ROLES,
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

    test('every theme defines all eight syntax roles from its own palette', () => {
        expect(SYNTAX_ROLES).toHaveLength(8);
        for (const id of THEME_IDS) {
            const theme = resolveTheme(id);
            const palette = Object.values(theme.colors);
            for (const role of SYNTAX_ROLES) {
                expect(theme.syntax[role]).toMatch(HEX_COLOR);
                expect(palette).toContain(theme.syntax[role]);
            }
        }
    });

    test('an unknown theme name returns the default theme', () => {
        expect(resolveTheme('no-such-theme').id).toBe(DEFAULT_THEME_ID);
    });
});
