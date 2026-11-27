/**
 * Measurement collector: a measurement event fills the measure atom, and a
 * completed turn appends one bounded sample per history. The kit answers
 * $.state only inside hooks, so writes are captured through a stub.
 */
import type { MeasureState, On, SessionContextBreakdown } from 'claude-code';

import { contextTrend } from '../src/signals/context';
import { describe, expect, mock, test } from 'claude-code/testing';

const RESET_ISO = '2026-11-26T12:00:00.000Z';

interface MeasureWrite {
    key: string;
    value: MeasureState;
}

function stubMeasure(on: On): { written: () => MeasureState | null } {
    let last: MeasureState | null = null;
    on('state.get', (_api, e) => {
        const read = e as unknown as { key: string };
        const held = read.key === 'measure' ? last : null;
        return { value: { value: held ?? undefined, version: 1 } };
    });
    mock.clock(on);
    on('session.measure', () => ({ changed: ['context'] }));
    on('turn.complete', () => ({ text: '' }));
    on('state.set', (_api, e) => {
        const write = e as unknown as MeasureWrite;
        if (write.key === 'measure') {
            last = write.value;
        }
        return { value: { isSet: true, version: 1 } };
    });
    return { written: () => last };
}

describe('collectMeasure', () => {
    test('a measurement event fills context, limits and cost', async ($, on) => {
        const seen = stubMeasure(on);
        await $.session.measure({
            context: { tokens: 1000, window: 200000, percent: 0.5 },
            rateLimits: [
                { kind: 'seven_day', percentUsed: 12, resetsAt: RESET_ISO },
                { kind: 'five_hour', percentUsed: 3 },
            ],
            cost: { usd: 1.25 },
            changed: ['context'],
        });
        expect(seen.written()).toMatchObject({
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

    test('the first cost reading stays the baseline, a costless reading sets none', async ($, on) => {
        const seen = stubMeasure(on);
        const base = {
            context: { tokens: 1, window: 10, percent: 1 },
            rateLimits: [],
            changed: ['context' as const],
        };
        await $.session.measure(base);
        expect(seen.written()?.baselineCostUsd).toBeNull();
        for (const usd of [100, 101, 102]) {
            await $.session.measure({ ...base, cost: { usd } });
        }
        expect(seen.written()?.baselineCostUsd).toBe(100);
        expect(seen.written()?.costUsd).toBe(102);
    });

    test('a snapshot without the field takes the next cost as baseline', async ($, on) => {
        let last: unknown = null;
        on('state.get', () => ({
            value: {
                value: {
                    contextTokens: null,
                    contextWindow: null,
                    contextPercent: null,
                    limits: [],
                    costUsd: 5,
                    linesAdded: null,
                    linesRemoved: null,
                    samples: {
                        context: [],
                        cost: [],
                        fiveHour: [],
                        sevenDay: [],
                    },
                },
                version: 1,
            },
        }));
        mock.clock(on);
        on('session.measure', () => ({ changed: ['context'] }));
        on('state.set', (_api, e) => {
            last = (e as unknown as MeasureWrite).value;
            return { value: { isSet: true, version: 1 } };
        });
        await $.session.measure({
            context: { tokens: 1, window: 10, percent: 1 },
            rateLimits: [],
            cost: { usd: 7 },
            changed: ['context'],
        });
        expect((last as MeasureState).baselineCostUsd).toBe(7);
    });

    test('a turn complete appends one sample and skips absent limits', async ($, on) => {
        const seen = stubMeasure(on);
        on('session.usage', () => ({
            value: {
                startedAt: 0,
                context: { tokens: 10, window: 100, percent: 10 },
                rateLimits: [{ kind: 'seven_day', percentUsed: 40 }],
                cost: { usd: 2 },
            },
        }));
        await $.turn.complete({
            answer: '',
            durationMs: 1,
            isAborted: false,
            turnId: 't1',
            reason: 'answer',
        });
        expect(seen.written()?.samples).toEqual({
            context: [10],
            cost: [2],
            fiveHour: [],
            sevenDay: [40],
        });
    });

    test('a turn complete holds the auto-compact threshold, off holds no count', async ($, on) => {
        const seen = stubMeasure(on);
        const breakdowns: Array<Partial<SessionContextBreakdown> | undefined> =
            [
                { isAutoCompactEnabled: true, autoCompactThreshold: 160000 },
                undefined,
                { isAutoCompactEnabled: false },
            ];
        let call = 0;
        on('session.usage', () => ({
            value: {
                startedAt: 0,
                context: {
                    tokens: 1,
                    window: 100,
                    percent: 1,
                    breakdown: breakdowns[call] as
                        SessionContextBreakdown | undefined,
                },
                rateLimits: [],
            },
        }));
        const turn = {
            answer: '',
            durationMs: 1,
            isAborted: false,
            turnId: 't1',
            reason: 'answer' as const,
        };
        const seenValues: unknown[] = [];
        for (call = 0; call < breakdowns.length; call += 1) {
            await $.turn.complete(turn);
            seenValues.push(seen.written()?.autoCompact);
        }
        expect(seenValues).toEqual([
            { isEnabled: true, thresholdTokens: 160000 },
            { isEnabled: true, thresholdTokens: 160000 },
            { isEnabled: false, thresholdTokens: null },
        ]);
    });

    test('a failed usage read keeps the held auto-compact value and the turn', async ($, on) => {
        const seen = stubMeasure(on);
        let isFailing = false;
        const held: SessionContextBreakdown = {
            categories: [],
            totalTokens: 1,
            maxTokens: 100,
            rawMaxTokens: 100,
            autocompactSource: 'auto',
            percentage: 1,
            gridRows: [],
            model: 'test-model',
            memoryFiles: [],
            mcpTools: [],
            agents: [],
            isAutoCompactEnabled: true,
            autoCompactThreshold: 160000,
            apiUsage: null,
        };
        on('session.usage', () => {
            if (isFailing) {
                throw new Error('usage unavailable');
            }
            return {
                value: {
                    startedAt: 0,
                    context: {
                        tokens: 1,
                        window: 100,
                        percent: 1,
                        breakdown: held,
                    },
                    rateLimits: [],
                },
            };
        });
        const turn = {
            answer: '',
            durationMs: 1,
            isAborted: false,
            turnId: 't1',
            reason: 'answer' as const,
        };
        await $.turn.complete(turn);
        isFailing = true;
        await expect($.turn.complete(turn)).resolves.toEqual({ text: '' });
        expect(seen.written()?.autoCompact).toEqual({
            isEnabled: true,
            thresholdTokens: 160000,
        });
    });

    test('a measure state without the field reads auto-compact as null', async ($, on) => {
        const held: { value?: MeasureState } = {};
        on('state.get', () => ({
            value: {
                value: {
                    contextTokens: null,
                    contextWindow: null,
                    contextPercent: null,
                    limits: [],
                    costUsd: null,
                    linesAdded: null,
                    linesRemoved: null,
                    samples: {
                        context: [],
                        cost: [],
                        fiveHour: [],
                        sevenDay: [],
                    },
                },
                version: 1,
            },
        }));
        mock.clock(on);
        on('turn.complete', () => ({ text: '' }));
        on('session.usage', () => ({
            value: {
                startedAt: 0,
                context: { tokens: 1, window: 100, percent: 1 },
                rateLimits: [],
            },
        }));
        on('state.set', (_api, e) => {
            const write = e as unknown as MeasureWrite;
            if (write.key === 'measure') {
                held.value = write.value;
            }
            return { value: { isSet: true, version: 1 } };
        });
        await $.turn.complete({
            answer: '',
            durationMs: 1,
            isAborted: false,
            turnId: 't1',
            reason: 'answer',
        });
        expect(held.value?.autoCompact).toBeNull();
    });

    test('three turns growing 3000 tokens give a 3000 trend, subagents add none', async ($, on) => {
        const seen = stubMeasure(on);
        let tokens = 10000;
        on('session.usage', () => ({
            value: {
                startedAt: 0,
                context: { tokens, window: 200000, percent: 5 },
                rateLimits: [],
            },
        }));
        const turn = {
            answer: '',
            durationMs: 1,
            isAborted: false,
            turnId: 't1',
            reason: 'answer' as const,
        };
        for (let count = 0; count < 3; count += 1) {
            await $.turn.complete(turn);
            tokens += 3000;
        }
        await $.turn.complete({ ...turn, agentId: 'a1' });
        const samples = seen.written()?.samples.context ?? [];
        expect(samples).toEqual([10000, 13000, 16000]);
        expect(contextTrend(samples, 200000, 80).addedPerTurn).toBe(3000);
    });
});
