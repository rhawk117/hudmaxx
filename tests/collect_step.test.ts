/**
 * Step collector: a streamed model step leaves its phases, usage, request
 * count, API time and one reply entry in state. The cores run against
 * in-memory deps; one engine-level test checks the hub hands back the result.
 */
import type {
    StepState,
    TurnStepChunk,
    TurnStepInput,
    TurnStepResult,
} from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

import {
    beginModelStepWith,
    finishModelStepWith,
    readStepStartWith,
    recordStepChunkWith,
} from '../src/signals/collect_step';
import { createFakeDeps } from './support/fake_deps';
import type { FakeDeps } from './support/fake_deps';

const START = 5_000;
const API_MS = 250;

const CHUNKS: TurnStepChunk[] = [
    { kind: 'thinking', index: 0, text: 'hm' },
    { kind: 'text', index: 1, text: 'hello' },
    {
        kind: 'tool',
        index: 2,
        id: 'tool_1',
        name: 'Bash',
    } as unknown as TurnStepChunk,
];

const RESULT = {
    turnId: 't1',
    index: 2,
    answer: 'hello',
    toolUses: [],
    stopReason: 'end_turn',
    usage: {
        /* eslint-disable @typescript-eslint/naming-convention -- the engine's field names */
        input_tokens: 10,
        output_tokens: 20,
        cache_read_input_tokens: 300,
        cache_creation_input_tokens: 40,
        ephemeral_5m_input_tokens: 15,
        ephemeral_1h_input_tokens: 25,
        /* eslint-enable @typescript-eslint/naming-convention */
        model: 'claude-test-model',
    },
} as unknown as TurnStepResult;

function stepInput(agentId?: string): TurnStepInput {
    return {
        turnId: 't1',
        index: 2,
        model: 'claude-test-model',
        messageCount: 1,
        agentId,
    };
}

interface Run {
    deps: FakeDeps;
    /** The step atom after the opening update and after each chunk. */
    seen: StepState[];
}

/** Runs a step the way the hub does, with an optional failed opening update. */
async function runStep(
    deps: FakeDeps,
    agentId?: string,
    options: { skipBegin?: boolean } = {},
): Promise<Run> {
    const e = stepInput(agentId);
    const seen: StepState[] = [];
    const startedAt = await readStepStartWith(deps);
    if (options.skipBegin !== true) {
        await beginModelStepWith(deps, e);
        seen.push(await deps.state.step.get());
    }
    for (const chunk of CHUNKS) {
        await recordStepChunkWith(deps, e, chunk);
        seen.push(await deps.state.step.get());
    }
    deps.setTime(START + API_MS);
    await finishModelStepWith(deps, e, { startedAt, result: RESULT });
    seen.push(await deps.state.step.get());
    return { deps, seen };
}

describe('collectStep', () => {
    test('walks the phases and ends idle', async () => {
        const { seen } = await runStep(createFakeDeps({ now: START }));
        const phases = seen.map((step) => step.phase);
        expect(phases).toContain('thinking');
        expect(phases).toContain('writing');
        expect(phases).toContain('tool');
        expect(phases.at(-1)).toBe('idle');
    });

    test('records usage by lifetime and the request count', async () => {
        const { deps } = await runStep(createFakeDeps({ now: START }));
        const final = await deps.state.step.get();
        expect(final.requestCount).toBe(1);
        expect(final.totals).toEqual({
            input: 10,
            cacheRead: 300,
            cacheWrite5m: 15,
            cacheWrite1h: 25,
            output: 20,
        });
        expect(final.requests).toHaveLength(1);
        expect(final.isThinking).toBe(true);
        expect(final.apiMs).toBe(API_MS);
    });

    test('appends one reply keyed by turn and step index', async () => {
        const { deps } = await runStep(createFakeDeps({ now: START }));
        const list = await deps.state.replies.get();
        expect(list).toHaveLength(1);
        expect(list[0]?.key).toBe('0:2');
        expect(list[0]?.usage.output).toBe(20);
    });

    test('a main step moves the pending row ids onto its reply', async () => {
        const deps = createFakeDeps({ now: START });
        await deps.state.pendingRows.update(() => ['r1', 'r2']);
        await runStep(deps);
        const list = await deps.state.replies.get();
        expect(list[0]?.rows).toEqual(['r1', 'r2']);
        expect(await deps.state.pendingRows.get()).toEqual([]);
    });

    test('a reply with no pending rows has an empty rows list', async () => {
        const { deps } = await runStep(createFakeDeps({ now: START }));
        expect((await deps.state.replies.get())[0]?.rows).toEqual([]);
    });

    test('a subagent step leaves the pending row ids alone', async () => {
        const deps = createFakeDeps({ now: START });
        await deps.state.pendingRows.update(() => ['r1']);
        await runStep(deps, 'agent-1');
        expect((await deps.state.replies.get())[0]?.rows).toEqual([]);
        expect(await deps.state.pendingRows.get()).toEqual(['r1']);
    });

    test('a failed opening update still counts API time from the real start', async () => {
        const { deps } = await runStep(
            createFakeDeps({ now: START }),
            undefined,
            {
                skipBegin: true,
            },
        );
        expect((await deps.state.step.get()).apiMs).toBe(API_MS);
    });

    test('a subagent step adds usage and keeps the main facts', async () => {
        const { deps } = await runStep(
            createFakeDeps({ now: START }),
            'agent-1',
        );
        const final = await deps.state.step.get();
        expect(final.requestCount).toBe(1);
        expect(final.totals.output).toBe(20);
        expect(final.requests[0]?.agentId).toBe('agent-1');
        expect(final.last).toBeNull();
        expect(final.lastRequestAt).toBeNull();
    });

    test('a subagent step chunks leave the main phase and flags alone', async () => {
        const { seen } = await runStep(
            createFakeDeps({ now: START }),
            'agent-1',
        );
        expect(seen.length).toBeGreaterThan(0);
        for (const step of seen) {
            expect(step.phase).toBe('idle');
            expect(step.isThinking).toBe(false);
            expect(step.effort).toBeNull();
        }
    });

    test('a subagent reply carries its id in the key', async () => {
        const { deps } = await runStep(
            createFakeDeps({ now: START }),
            'agent-1',
        );
        const list = await deps.state.replies.get();
        expect(list[0]?.key).toBe('agent-1:2');
        expect(list[0]?.agentId).toBe('agent-1');
    });
});

describe('the step hook', () => {
    test('hands back the result it received', async ($, on) => {
        mock.clock(on, { now: START });
        on('turn.step', async function* () {
            await Promise.resolve();
            yield* CHUNKS;
            return RESULT;
        });
        const stream = $.turn.step(stepInput());
        let step = await stream.next();
        while (step.done !== true) {
            step = await stream.next();
        }
        expect(step.value).toEqual(RESULT);
    });
});
