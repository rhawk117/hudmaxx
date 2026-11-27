/**
 * Context growth trend: tokens added per completed turn and the turns left
 * before the engine compacts. Pure module: samples in, estimate out.
 */
export interface ContextTrend {
    addedPerTurn: number | null;
    turnsLeft: number | null;
}

// NOTE:: fallback only, used until the session's own threshold has been read.
export const COMPACT_AT_PERCENT = 95;

const PERCENT = 100;
const MIN_SAMPLES = 2;

function meanRise(samples: readonly number[]): number | null {
    const rises: number[] = [];
    let previous = samples[0];
    for (const sample of samples) {
        if (previous !== undefined && sample > previous) {
            rises.push(sample - previous);
        }
        previous = sample;
    }
    if (rises.length === 0) {
        return null;
    }
    return rises.reduce((sum, rise) => sum + rise, 0) / rises.length;
}

export function contextTrend(
    samples: readonly number[],
    windowTokens: number | null,
    compactAtPercent: number | null,
): ContextTrend {
    const empty: ContextTrend = { addedPerTurn: null, turnsLeft: null };
    if (samples.length < MIN_SAMPLES) {
        return empty;
    }
    const addedPerTurn = meanRise(samples);
    if (addedPerTurn === null) {
        return empty;
    }
    if (
        windowTokens === null ||
        windowTokens <= 0 ||
        compactAtPercent === null
    ) {
        return { addedPerTurn, turnsLeft: null };
    }
    const limit = (windowTokens * compactAtPercent) / PERCENT;
    const room = limit - (samples.at(-1) ?? 0);
    return {
        addedPerTurn,
        turnsLeft: Math.max(0, Math.floor(room / addedPerTurn)),
    };
}
