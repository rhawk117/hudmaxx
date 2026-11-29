/**
 * Pure animation helpers: a twinkling glyph, a burst that settles on an icon,
 * and a shimmer whose three-cell highlight sweeps across text.
 * Every result depends only on the arguments.
 */
import { BURST_FRAMES, TWINKLE_FRAMES } from '../palette/sparkle';
import type { ColorRole } from '../palette/themes';

import type { Cell } from './layout';

const HIGHLIGHT_WIDTH = 3;
const SHIMMER_PRIORITY = 0;
const SEGMENTER = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function wrap(frame: number, length: number): number {
    const whole = Math.trunc(frame);
    return ((whole % length) + length) % length;
}

export function twinkle(frame: number): string {
    return TWINKLE_FRAMES[wrap(frame, TWINKLE_FRAMES.length)] ?? '';
}

export function burst(frame: number, icon: string): string {
    const whole = Math.trunc(frame);
    if (whole < 0 || whole >= BURST_FRAMES.length) {
        return icon;
    }
    return BURST_FRAMES[whole] ?? icon;
}

function isLit(index: number, start: number, count: number): boolean {
    const offset = (index - start + count) % count;
    return offset < HIGHLIGHT_WIDTH;
}

/**
 * Splits text into one cell per grapheme; the cells whose index falls in the
 * three-cell window starting at the frame (wrapping at the end) take the text
 * role and the rest take the given role.
 */
export function shimmer(text: string, frame: number, role: ColorRole): Cell[] {
    const pieces = Array.from(SEGMENTER.segment(text), (part) => part.segment);
    if (pieces.length === 0) {
        return [];
    }
    const start = wrap(frame, pieces.length);
    return pieces.map((piece, index) => ({
        text: piece,
        priority: SHIMMER_PRIORITY,
        role: isLit(index, start, pieces.length) ? 'text' : role,
    }));
}
