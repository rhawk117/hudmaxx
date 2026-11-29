/**
 * Twinkle and burst frames, and the shimmer highlight window.
 */
import { describe, expect, test } from 'claude-code/testing';

import { burst, shimmer, twinkle } from '../src/render/animate';
import { displayWidth } from '../src/render/width';

const COMBINING_ACUTE = String.fromCodePoint(0x301);

function lit(text: string, frame: number): number[] {
    return shimmer(text, frame, 'dim').flatMap((cell, index) =>
        cell.role === 'text' ? [index] : [],
    );
}

describe('twinkle', () => {
    test('cycles four one-cell glyphs and repeats', () => {
        const frames = [0, 1, 2, 3, 4].map((frame) => twinkle(frame));
        expect(frames).toEqual(['✦', '✧', '⋆', '✧', '✦']);
        expect(frames.every((glyph) => displayWidth(glyph) === 1)).toBe(true);
    });
});

describe('burst', () => {
    test('opens with three glyphs then holds the icon', () => {
        const frames = [0, 1, 2, 3, 9].map((frame) => burst(frame, '●'));
        expect(frames).toEqual(['·', '✧', '✦', '●', '●']);
    });
});

describe('shimmer', () => {
    test('moves the three-cell highlight right one cell a frame and wraps', () => {
        expect(lit('abcdef', 0)).toEqual([0, 1, 2]);
        expect(lit('abcdef', 1)).toEqual([1, 2, 3]);
        expect(lit('abcdef', 4)).toEqual([0, 4, 5]);
        expect(lit('abcdef', 6)).toEqual([0, 1, 2]);
    });

    test('joins back to the text with wide and combining characters', () => {
        const text = `a漢e${COMBINING_ACUTE}b`;
        const cells = shimmer(text, 2, 'dim');
        expect(cells.map((cell) => cell.text).join('')).toBe(text);
        expect(cells).toHaveLength(4);
    });

    test('is pure and handles empty text', () => {
        expect(shimmer('abc', 5, 'dim')).toEqual(shimmer('abc', 5, 'dim'));
        expect(shimmer('', 3, 'dim')).toEqual([]);
    });
});
