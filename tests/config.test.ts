/**
 * Tests for parseConfig: defaults for missing or malformed options.
 */
import { describe, expect, test } from 'claude-code/testing';
import { DEFAULT_CONFIG, parseConfig } from '../src/signals/config';

describe('parseConfig', () => {
    test('returns the defaults for non-object input', () => {
        expect(parseConfig(undefined)).toEqual(DEFAULT_CONFIG);
        expect(parseConfig(null)).toEqual(DEFAULT_CONFIG);
        expect(parseConfig('nope')).toEqual(DEFAULT_CONFIG);
    });

    test('defaults the glyph set to nerd', () => {
        expect(DEFAULT_CONFIG.glyphs).toBe('nerd');
        expect(parseConfig({}).glyphs).toBe('nerd');
    });

    test('reads valid values', () => {
        const config = parseConfig({
            theme: 'dracula',
            glyphs: 'nerd',
            loopRepeatCount: 5,
            paceRatioLimit: 2.5,
        });
        expect(config.theme).toBe('dracula');
        expect(config.glyphs).toBe('nerd');
        expect(config.thresholds.loopRepeatCount).toBe(5);
        expect(config.thresholds.paceRatioLimit).toBe(2.5);
        expect(config.thresholds.contextGradeB).toBe(
            DEFAULT_CONFIG.thresholds.contextGradeB,
        );
    });

    test('falls back on malformed or out-of-range values', () => {
        const config = parseConfig({
            theme: 42,
            glyphs: 'emoji',
            contextGradeB: '50',
            contextGradeC: 101,
            cacheMissWindow: 0,
            loopRepeatCount: Number.NaN,
            paceRatioLimit: -1,
        });
        expect(config).toEqual(DEFAULT_CONFIG);
    });

    test('rejects fractional counts', () => {
        const config = parseConfig({
            cacheMissWindow: 2.5,
            loopRepeatCount: 3.5,
            cacheColdRecacheTokens: 100.5,
        });
        expect(config.thresholds.cacheMissWindow).toBe(
            DEFAULT_CONFIG.thresholds.cacheMissWindow,
        );
        expect(config.thresholds.loopRepeatCount).toBe(
            DEFAULT_CONFIG.thresholds.loopRepeatCount,
        );
        expect(config.thresholds.cacheColdRecacheTokens).toBe(
            DEFAULT_CONFIG.thresholds.cacheColdRecacheTokens,
        );
    });

    test('resets all four grades together when out of order', () => {
        const config = parseConfig({
            contextGradeB: 80,
            contextGradeC: 60,
            contextGradeD: 90,
            contextGradeF: 95,
        });
        expect(config.thresholds.contextGradeB).toBe(50);
        expect(config.thresholds.contextGradeC).toBe(70);
        expect(config.thresholds.contextGradeD).toBe(85);
        expect(config.thresholds.contextGradeF).toBe(92);
    });

    test('accepts values exactly on each bound', () => {
        const config = parseConfig({
            contextGradeB: 0,
            contextGradeC: 10,
            contextGradeD: 20,
            contextGradeF: 100,
            cacheMissWindow: 1,
            loopRepeatCount: 2,
            cacheColdRecacheTokens: 0,
            paceRatioLimit: 0,
        });
        expect(config.thresholds.contextGradeB).toBe(0);
        expect(config.thresholds.contextGradeF).toBe(100);
        expect(config.thresholds.cacheMissWindow).toBe(1);
        expect(config.thresholds.loopRepeatCount).toBe(2);
        expect(config.thresholds.cacheColdRecacheTokens).toBe(0);
        expect(config.thresholds.paceRatioLimit).toBe(0);
    });

    test('falls back to the default theme for a blank name', () => {
        expect(parseConfig({ theme: '' }).theme).toBe(DEFAULT_CONFIG.theme);
        expect(parseConfig({ theme: '   ' }).theme).toBe(DEFAULT_CONFIG.theme);
    });
});
