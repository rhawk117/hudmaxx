/**
 * Sparklines drawn from number samples as block glyphs.
 * Pure: the most recent samples win when there are more than the width.
 */
import { SPARK_BLOCKS } from '../palette/glyphs';

const LOWEST = SPARK_BLOCKS[0] ?? '';
const TOP_LEVEL = SPARK_BLOCKS.length - 1;

function glyphFor(sample: number, low: number, span: number): string {
    if (span <= 0) {
        return LOWEST;
    }
    const level = Math.round(((sample - low) / span) * TOP_LEVEL);
    return SPARK_BLOCKS[level] ?? LOWEST;
}

export function sparkline(samples: readonly number[], width: number): string {
    if (!Number.isFinite(width) || width < 1) {
        return '';
    }
    const cells = Math.floor(width);
    const recent = samples.slice(-cells);
    const low = Math.min(...recent);
    const span = Math.max(...recent) - low;
    const drawn = recent.map((sample) => glyphFor(sample, low, span));
    return LOWEST.repeat(cells - recent.length) + drawn.join('');
}
