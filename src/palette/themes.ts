/**
 * Theme registry. Each theme is one ThemeSpec in theme_specs, holding its
 * base colours, background and hue seeds; this module derives the named hues
 * and the syntax table from it. Surfaces ask for a role and never hold a hex
 * value. A new theme is one spec file plus one entry in THEME_SPECS.
 */

import {
    HUE_NAMES,
    SYNTAX_COLOR,
    SYNTAX_ROLES,
    huesFor,
    type SyntaxRole,
} from './hues';
import { BASE_COLOR_ROLES } from './spec';
import type { ThemeSpec } from './spec';
import { TOKYO_NIGHT } from './theme_specs/tokyo_night';
import { CATPPUCCIN_MOCHA } from './theme_specs/catppuccin_mocha';
import { GRUVBOX_DARK } from './theme_specs/gruvbox_dark';
import { NORD } from './theme_specs/nord';
import { DRACULA } from './theme_specs/dracula';
import { SOLARIZED_LIGHT } from './theme_specs/solarized_light';

export { SYNTAX_COLOR, SYNTAX_ROLES } from './hues';
export type { SyntaxRole } from './hues';

export const COLOR_ROLES = [...BASE_COLOR_ROLES, ...HUE_NAMES] as const;

export type ColorRole = (typeof COLOR_ROLES)[number];

export interface Theme {
    id: string;
    label: string;
    background: string;
    colors: Readonly<Record<ColorRole, string>>;
    syntax: Readonly<Record<SyntaxRole, string>>;
}

export const THEME_SPECS: readonly ThemeSpec[] = [
    TOKYO_NIGHT,
    CATPPUCCIN_MOCHA,
    GRUVBOX_DARK,
    NORD,
    DRACULA,
    SOLARIZED_LIGHT,
];

/** The named hues from the spec's seeds; syntax colours through SYNTAX_COLOR. */
function withSyntax(spec: ThemeSpec): Theme {
    const palette = {
        ...spec.colors,
        ...huesFor(spec.seed, spec.colors.text, spec.colors.dim),
    };
    return {
        id: spec.id,
        label: spec.label,
        background: spec.background,
        colors: palette,
        syntax: Object.fromEntries(
            SYNTAX_ROLES.map((role) => [role, palette[SYNTAX_COLOR[role]]]),
        ) as Record<SyntaxRole, string>,
    };
}

export const THEMES: readonly Theme[] = THEME_SPECS.map((spec) =>
    withSyntax(spec),
);

export const THEME_IDS: readonly string[] = THEMES.map((theme) => theme.id);

export const DEFAULT_THEME_ID = TOKYO_NIGHT.id;

const DEFAULT_THEME = withSyntax(TOKYO_NIGHT);

export function resolveTheme(id: string): Theme {
    const found = THEMES.find((theme) => theme.id === id);
    if (found === undefined) {
        return DEFAULT_THEME;
    }
    return found;
}
