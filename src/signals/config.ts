/**
 * Typed plugin configuration. The option keys and defaults mirror the
 * userConfig entries in .claude-plugin/plugin.json; a missing or malformed
 * value falls back to the documented default.
 */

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
    glyphs: 'unicode' | 'nerd';
    thresholds: HealthThresholds;
}

interface Bounds {
    min: number;
    max: number;
}

const PERCENT: Bounds = { min: 0, max: 100 };
const NON_NEGATIVE: Bounds = { min: 0, max: Number.POSITIVE_INFINITY };
const AT_LEAST_ONE: Bounds = { min: 1, max: Number.POSITIVE_INFINITY };
const AT_LEAST_TWO: Bounds = { min: 2, max: Number.POSITIVE_INFINITY };

const THRESHOLD_BOUNDS: Record<keyof HealthThresholds, Bounds> = {
    contextGradeB: PERCENT,
    contextGradeC: PERCENT,
    contextGradeD: PERCENT,
    contextGradeF: PERCENT,
    cacheColdRecacheTokens: NON_NEGATIVE,
    cacheMissWindow: AT_LEAST_ONE,
    loopRepeatCount: AT_LEAST_TWO,
    paceRatioLimit: NON_NEGATIVE,
    paceResetMinHours: NON_NEGATIVE,
    cacheColdToastSeconds: AT_LEAST_ONE,
};

export const DEFAULT_CONFIG: HudConfig = {
    theme: 'tokyo-night',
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
    return raw;
}

function readTheme(raw: unknown): string {
    if (typeof raw === 'string' && raw.trim() !== '') {
        return raw.trim();
    }
    return DEFAULT_CONFIG.theme;
}

function readGlyphs(raw: unknown): HudConfig['glyphs'] {
    if (raw === 'unicode' || raw === 'nerd') {
        return raw;
    }
    return DEFAULT_CONFIG.glyphs;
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
    return thresholds;
}

export function parseConfig(options: unknown): HudConfig {
    const record = asRecord(options);
    return {
        theme: readTheme(record.theme),
        glyphs: readGlyphs(record.glyphs),
        thresholds: readThresholds(record),
    };
}
