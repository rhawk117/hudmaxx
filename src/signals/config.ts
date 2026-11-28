/**
 * Typed plugin configuration. The option keys and defaults mirror the
 * userConfig entries in .claude-plugin/plugin.json; a missing or malformed
 * value falls back to the documented default.
 */
import { isGlyphSet } from '../palette/glyphs';
import type { GlyphSet } from '../palette/glyphs';
import { DEFAULT_THEME_ID } from '../palette/themes';

export interface HealthThresholds {
    contextGradeB: number;
    contextGradeC: number;
    contextGradeD: number;
    contextGradeF: number;
    cacheColdRecacheTokens: number;
    cacheMissWindow: number;
    loopRepeatCount: number;
    paceRatioLimit: number;
    paceResetMinHours: number;
    cacheColdToastSeconds: number;
}

export interface HudConfig {
    theme: string;
    glyphs: GlyphSet;
    thresholds: HealthThresholds;
}

interface Bounds {
    min: number;
    max: number;
    whole: boolean;
}

const PERCENT: Bounds = { min: 0, max: 100, whole: false };
const NON_NEGATIVE: Bounds = {
    min: 0,
    max: Number.POSITIVE_INFINITY,
    whole: false,
};
const NON_NEGATIVE_COUNT: Bounds = { ...NON_NEGATIVE, whole: true };
const AT_LEAST_ONE: Bounds = {
    min: 1,
    max: Number.POSITIVE_INFINITY,
    whole: false,
};
const AT_LEAST_ONE_COUNT: Bounds = { ...AT_LEAST_ONE, whole: true };
const AT_LEAST_TWO_COUNT: Bounds = {
    min: 2,
    max: Number.POSITIVE_INFINITY,
    whole: true,
};

const THRESHOLD_BOUNDS: Record<keyof HealthThresholds, Bounds> = {
    contextGradeB: PERCENT,
    contextGradeC: PERCENT,
    contextGradeD: PERCENT,
    contextGradeF: PERCENT,
    cacheColdRecacheTokens: NON_NEGATIVE_COUNT,
    cacheMissWindow: AT_LEAST_ONE_COUNT,
    loopRepeatCount: AT_LEAST_TWO_COUNT,
    paceRatioLimit: NON_NEGATIVE,
    paceResetMinHours: NON_NEGATIVE,
    cacheColdToastSeconds: AT_LEAST_ONE,
};

export const DEFAULT_CONFIG: HudConfig = {
    theme: DEFAULT_THEME_ID,
    glyphs: 'unicode',
    thresholds: {
        contextGradeB: 50,
        contextGradeC: 70,
        contextGradeD: 85,
        contextGradeF: 92,
        cacheColdRecacheTokens: 50_000,
        cacheMissWindow: 3,
        loopRepeatCount: 3,
        paceRatioLimit: 1.5,
        paceResetMinHours: 1,
        cacheColdToastSeconds: 30,
    },
};

function asRecord(value: unknown): Record<string, unknown> {
    if (typeof value === 'object' && value !== null) {
        return value as Record<string, unknown>;
    }
    return {};
}

function readNumber(raw: unknown, bounds: Bounds, fallback: number): number {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        return fallback;
    }
    if (raw < bounds.min || raw > bounds.max) {
        return fallback;
    }
    if (bounds.whole && !Number.isInteger(raw)) {
        return fallback;
    }
    return raw;
}

function readTheme(raw: unknown): string {
    if (typeof raw === 'string' && raw.trim() !== '') {
        return raw.trim();
    }
    return DEFAULT_CONFIG.theme;
}

function readGlyphs(raw: unknown): GlyphSet {
    if (isGlyphSet(raw)) {
        return raw;
    }
    return DEFAULT_CONFIG.glyphs;
}

function withOrderedGrades(thresholds: HealthThresholds): HealthThresholds {
    const { contextGradeB, contextGradeC, contextGradeD, contextGradeF } =
        thresholds;
    if (
        contextGradeB < contextGradeC &&
        contextGradeC < contextGradeD &&
        contextGradeD < contextGradeF
    ) {
        return thresholds;
    }
    const defaults = DEFAULT_CONFIG.thresholds;
    return {
        ...thresholds,
        contextGradeB: defaults.contextGradeB,
        contextGradeC: defaults.contextGradeC,
        contextGradeD: defaults.contextGradeD,
        contextGradeF: defaults.contextGradeF,
    };
}

function readThresholds(options: Record<string, unknown>): HealthThresholds {
    const thresholds = { ...DEFAULT_CONFIG.thresholds };
    for (const key of Object.keys(thresholds) as Array<
        keyof HealthThresholds
    >) {
        thresholds[key] = readNumber(
            options[key],
            THRESHOLD_BOUNDS[key],
            thresholds[key],
        );
    }
    return withOrderedGrades(thresholds);
}

export function parseConfig(options: unknown): HudConfig {
    const record = asRecord(options);
    return {
        theme: readTheme(record.theme),
        glyphs: readGlyphs(record.glyphs),
        thresholds: readThresholds(record),
    };
}
