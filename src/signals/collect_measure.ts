/**
 * Measurement collector: a measurement event fills the measure atom with the
 * context fill, rate limits and cost; a completed turn re-reads the session
 * usage and appends one sample to each bounded history. Nothing here draws.
 */
import type {
    Args,
    AutoCompact,
    SessionUsage,
    EngineInterface,
    SessionContextUsage,
    SessionCost,
    SessionRateLimit,
} from 'claude-code';

import { createSession } from '../adapter/session';
import type { Session } from '../adapter/session';
import { MAX_SAMPLES, createState } from '../adapter/state';
import type { HudState as State } from '../adapter/state';

const FIVE_HOUR = 'five_hour';
const SEVEN_DAY = 'seven_day';

export interface MeasureDeps {
    state: State;
    session: Session;
}

interface Reading {
    context: SessionContextUsage;
    rateLimits: SessionRateLimit[];
    cost?: SessionCost;
}

type Measure = Awaited<ReturnType<State['measure']['get']>>;

function createDeps($: EngineInterface): MeasureDeps {
    return {
        state: createState($),
        session: createSession($),
    };
}

function parseResetsAt(raw: string | undefined): number | null {
    if (raw === undefined) {
        return null;
    }
    const parsed = Date.parse(raw);
    if (Number.isNaN(parsed)) {
        return null;
    }
    return parsed;
}

function baselineFor(current: Measure, reading: Reading): number | null {
    const held = (current as Partial<Measure>).baselineCostUsd;
    if (held !== undefined && held !== null) {
        return held;
    }
    return reading.cost?.usd ?? null;
}

function applyReading(current: Measure, reading: Reading): Measure {
    return {
        ...current,
        contextTokens: reading.context.tokens ?? null,
        contextWindow: reading.context.window,
        contextPercent: reading.context.percent ?? null,
        limits: reading.rateLimits.map((limit) => ({
            kind: limit.kind,
            percentUsed: limit.percentUsed,
            resetsAt: parseResetsAt(limit.resetsAt),
        })),
        costUsd: reading.cost?.usd ?? null,
        baselineCostUsd: baselineFor(current, reading),
    };
}

function readAutoCompact(
    current: Measure,
    reading: SessionUsage,
): AutoCompact | null {
    const held = (current as Partial<Measure>).autoCompact ?? null;
    const breakdown = reading.context.breakdown;
    if (breakdown === undefined) {
        return held;
    }
    return {
        isEnabled: breakdown.isAutoCompactEnabled,
        thresholdTokens: breakdown.autoCompactThreshold ?? null,
    };
}

function appendSample(history: number[], value: number | null): number[] {
    if (value === null) {
        return history;
    }
    return [...history, value].slice(-MAX_SAMPLES);
}

function limitPercent(current: Measure, kind: string): number | null {
    const found = current.limits.find((limit) => limit.kind === kind);
    return found?.percentUsed ?? null;
}

function appendSamples(current: Measure): Measure {
    const { samples } = current;
    return {
        ...current,
        samples: {
            context: appendSample(samples.context, current.contextTokens),
            cost: appendSample(samples.cost, current.costUsd),
            fiveHour: appendSample(
                samples.fiveHour,
                limitPercent(current, FIVE_HOUR),
            ),
            sevenDay: appendSample(
                samples.sevenDay,
                limitPercent(current, SEVEN_DAY),
            ),
        },
    };
}

export async function recordMeasure(
    $: EngineInterface,
    e: Args<'session.measure'>,
): Promise<void> {
    try {
        const { state } = createDeps($);
        await state.measure.update((current) => applyReading(current, e));
    } catch {
        // NOTE:: a collector that throws must never break a measurement.
    }
}

export async function sampleUsage(
    $: EngineInterface,
    e: Args<'turn.complete'>,
): Promise<void> {
    if (e.agentId !== undefined) {
        return;
    }
    try {
        const { state, session } = createDeps($);
        const reading = await session.usage();
        await state.measure.update((current) =>
            appendSamples({
                ...applyReading(current, reading),
                autoCompact: readAutoCompact(current, reading),
            }),
        );
    } catch {
        // NOTE:: a collector that throws must never break a turn.
    }
}
