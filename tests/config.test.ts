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
});
