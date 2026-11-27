/**
 * Display width, truncate and pad behavior on box-drawing, wide and emoji text.
 */
import { describe, expect, test } from 'claude-code/testing';

import { displayWidth, padEnd, padStart, truncate } from '../src/render/width';

describe('displayWidth', () => {
    test('counts ASCII and box-drawing glyphs as one column', () => {
        expect(displayWidth('hello')).toBe(5);
        expect(displayWidth('╭──╮│█▓░')).toBe(8);
    });

    test('counts wide East Asian text as two columns', () => {
        expect(displayWidth('日本語')).toBe(6);
        expect(displayWidth('ＡＢ')).toBe(4);
    });

    test('counts emoji as two columns and combining marks as zero', () => {
        expect(displayWidth('🚀')).toBe(2);
        expect(displayWidth('é')).toBe(1);
        expect(displayWidth('')).toBe(0);
    });

    test('measures a base letter with a combining mark as one column', () => {
        expect(displayWidth('e\u0301')).toBe(1);
        expect(displayWidth('\u1112\u1161\u11ab')).toBe(2);
    });

    test('measures a joined emoji sequence as its first glyph', () => {
        const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
        expect(displayWidth(family)).toBe(2);
    });
});

describe('truncate', () => {
    test('returns text that already fits unchanged', () => {
        expect(truncate('abc', 3)).toBe('abc');
    });

    test('cuts with an ellipsis within the column budget', () => {
        expect(truncate('abcdef', 4)).toBe('abc…');
        expect(displayWidth(truncate('日本語テキスト', 6))).toBeLessThanOrEqual(
            6,
        );
        expect(truncate('日本語テキスト', 6).endsWith('…')).toBe(true);
        expect(displayWidth(truncate('🚀🚀🚀', 4))).toBeLessThanOrEqual(4);
    });

    test('keeps exactly the glyphs that fit plus the ellipsis', () => {
        expect(truncate('\u{1F680}\u{1F680}\u{1F680}', 4)).toBe(
            '\u{1F680}\u2026',
        );
        expect(truncate('日本語テキスト', 6)).toBe('日本…');
    });

    test('never cuts inside a joined sequence', () => {
        const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
        expect(truncate(`${family}abc`, 3)).toBe(`${family}\u2026`);
    });

    test('returns an empty string for no columns', () => {
        expect(truncate('abc', 0)).toBe('');
        expect(truncate('abc', Number.NaN)).toBe('');
        expect(truncate('abc', Number.POSITIVE_INFINITY)).toBe('');
    });
});

describe('pad', () => {
    test('pads by display width on either side', () => {
        expect(padEnd('日本', 6)).toBe('日本  ');
        expect(padStart('ab', 4)).toBe('  ab');
        expect(padEnd('abcdef', 3)).toBe('abcdef');
    });
});
