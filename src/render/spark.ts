/**
 * Sparklines drawn from number samples as block glyphs.
 * Pure: the most recent samples win when there are more than the width.
 */

const GLYPHS: readonly string[] = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
const LOWEST = GLYPHS[0] ?? '▁';
const TOP_LEVEL = GLYPHS.length - 1;

function glyphFor(sample: number, low: number, span: number): string {
    if (span <= 0) {
        return LOWEST;
    }
    const level = Math.round(((sample - low) / span) * TOP_LEVEL);
    return GLYPHS[level] ?? LOWEST;
}

export function sparkline(samples: readonly number[], width: number): string {
    if (width <= 0) {
        return '';
    }
    const recent = samples.slice(-width);
    const low = Math.min(...recent);
    const span = Math.max(...recent) - low;
    const drawn = recent.map((sample) => glyphFor(sample, low, span));
    return LOWEST.repeat(width - recent.length) + drawn.join('');
}
