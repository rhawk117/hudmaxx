/**
 * Measurement collector: a measurement event fills the measure atom, and a
 * completed turn appends one bounded sample per history. The cores run
 * against in-memory deps; one hook test checks a failed usage read leaves the
 * turn alone.
 */
import type {
    Args,
    MeasureState,
    SessionContextBreakdown,
    SessionUsage,
} from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import { contextTrend } from '../src/signals/context';
import {
    recordMeasureWith,
    sampleUsageWith,
} from '../src/signals/collect_measure';
import { createFakeDeps } from './support/fake_deps';
import type { FakeDeps } from './support/fake_deps';

const RESET_ISO = '2026-11-26T12:00:00.000Z';

const TURN: Args<'turn.complete'> = {
    answer: '',
    durationMs: 1,
    isAborted: false,
    turnId: 't1',
    reason: 'answer',
};

/** A measure atom written before the baseline and auto-compact fields existed. */
const LEGACY = {
    contextTokens: null,
    contextWindow: null,
    contextPercent: null,
    limits: [],
    costUsd: 5,
    linesAdded: null,
    linesRemoved: null,
    samples: { context: [], cost: [], fiveHour: [], sevenDay: [] },
} as unknown as MeasureState;

function usage(
    context: SessionUsage['context'],
    extra: Partial<SessionUsage> = {},
): SessionUsage {
    const reading: SessionUsage = {
        startedAt: 0,
        context,
        rateLimits: [],
        ...extra,
    };
    return reading;
}

function usageDeps(read: () => SessionUsage): FakeDeps {
    return createFakeDeps({
        session: { usage: () => Promise.resolve(read()) },
    });
}

function measured(deps: FakeDeps): Promise<MeasureState> {
    return deps.state.measure.get();
}

describe('collectMeasure', () => {
    test('a measurement event fills context, limits and cost', async () => {
        const deps = createFakeDeps();
        await recordMeasureWith(deps, {
            context: { tokens: 1000, window: 200000, percent: 0.5 },
            rateLimits: [
                { kind: 'seven_day', percentUsed: 12, resetsAt: RESET_ISO },
                { kind: 'five_hour', percentUsed: 3 },
            ],
            cost: { usd: 1.25 },
            changed: ['context'],
        });
        expect(await measured(deps)).toMatchObject({
            contextTokens: 1000,
            contextWindow: 200000,
            contextPercent: 0.5,
            costUsd: 1.25,
            linesAdded: null,
            limits: [
                {
                    kind: 'seven_day',
                    percentUsed: 12,
                    resetsAt: Date.parse(RESET_ISO),
                },
                { kind: 'five_hour', percentUsed: 3, resetsAt: null },
            ],
        });
    });

    test('the first cost reading stays the baseline, a costless reading sets none', async () => {
        const deps = createFakeDeps();
        const base: Args<'session.measure'> = {
            context: { tokens: 1, window: 10, percent: 1 },
            rateLimits: [],
            changed: ['context'],
        };
        await recordMeasureWith(deps, base);
        expect((await measured(deps)).baselineCostUsd).toBeNull();
        for (const usd of [100, 101, 102]) {
            await recordMeasureWith(deps, { ...base, cost: { usd } });
        }
        expect((await measured(deps)).baselineCostUsd).toBe(100);
        expect((await measured(deps)).costUsd).toBe(102);
    });

    test('a snapshot without the field takes the next cost as baseline', async () => {
        const deps = createFakeDeps();
        await deps.state.measure.update(() => LEGACY);
        await recordMeasureWith(deps, {
            context: { tokens: 1, window: 10, percent: 1 },
            rateLimits: [],
            cost: { usd: 7 },
            changed: ['context'],
        });
        expect((await measured(deps)).baselineCostUsd).toBe(7);
    });

    test('a turn complete appends one sample and skips absent limits', async () => {
        const deps = usageDeps(() =>
            usage(
                { tokens: 10, window: 100, percent: 10 },
                {
                    rateLimits: [{ kind: 'seven_day', percentUsed: 40 }],
                    cost: { usd: 2 },
                },
            ),
        );
        await sampleUsageWith(deps, TURN);
        expect((await measured(deps)).samples).toEqual({
            context: [10],
            cost: [2],
            fiveHour: [],
            sevenDay: [40],
        });
    });

    test('a turn complete holds the auto-compact threshold, off holds no count', async () => {
        const breakdowns: Array<Partial<SessionContextBreakdown> | undefined> =
            [
                { isAutoCompactEnabled: true, autoCompactThreshold: 160000 },
                undefined,
                { isAutoCompactEnabled: false },
            ];
        let call = 0;
        const deps = usageDeps(() =>
            usage({
                tokens: 1,
                window: 100,
                percent: 1,
                breakdown: breakdowns[call] as
                    SessionContextBreakdown | undefined,
            }),
        );
        const seen: unknown[] = [];
        for (call = 0; call < breakdowns.length; call += 1) {
            await sampleUsageWith(deps, TURN);
            seen.push((await measured(deps)).autoCompact);
        }
        expect(seen).toEqual([
            { isEnabled: true, thresholdTokens: 160000 },
            { isEnabled: true, thresholdTokens: 160000 },
            { isEnabled: false, thresholdTokens: null },
        ]);
    });

    test('a failed usage read keeps the held auto-compact value', async () => {
        let isFailing = false;
        const held: Partial<SessionContextBreakdown> = {
            isAutoCompactEnabled: true,
            autoCompactThreshold: 160000,
        };
        // NOTE:: the collector reads only these two fields of the breakdown
        const breakdown = held as SessionContextBreakdown;
        const deps = createFakeDeps({
            session: {
                usage: () =>
                    isFailing
                        ? Promise.reject(new Error('usage unavailable'))
                        : Promise.resolve(
                              usage({
                                  tokens: 1,
                                  window: 100,
                                  percent: 1,
                                  breakdown,
                              }),
                          ),
            },
        });
        await sampleUsageWith(deps, TURN);
        isFailing = true;
        await expect(sampleUsageWith(deps, TURN)).rejects.toThrow(
            'usage unavailable',
        );
        expect((await measured(deps)).autoCompact).toEqual({
            isEnabled: true,
            thresholdTokens: 160000,
        });
    });

    test('a measure state without the field reads auto-compact as null', async () => {
        const deps = usageDeps(() =>
            usage({ tokens: 1, window: 100, percent: 1 }),
        );
        await deps.state.measure.update(() => LEGACY);
        await sampleUsageWith(deps, TURN);
        expect((await measured(deps)).autoCompact).toBeNull();
    });

    test('three turns growing 3000 tokens give a 3000 trend, subagents add none', async () => {
        let tokens = 10000;
        const deps = usageDeps(() =>
            usage({ tokens, window: 200000, percent: 5 }),
        );
        for (let count = 0; count < 3; count += 1) {
            await sampleUsageWith(deps, TURN);
            tokens += 3000;
        }
        await sampleUsageWith(deps, { ...TURN, agentId: 'a1' });
        const samples = (await measured(deps)).samples.context;
        expect(samples).toEqual([10000, 13000, 16000]);
        expect(contextTrend(samples, 200000, 80).addedPerTurn).toBe(3000);
    });
});

describe('the measure hooks', () => {
    test('a failed usage read leaves the turn complete alone', async ($, on) => {
        on('turn.complete', () => ({ text: '' }));
        on('session.usage', () => {
            throw new Error('usage unavailable');
        });
        await expect($.turn.complete(TURN)).resolves.toEqual({ text: '' });
    });
});
