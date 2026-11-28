/**
 * Step collector: a streamed model step leaves its phases, usage, request
 * count, API time and one reply entry in state, and hands the engine the
 * result it received. The kit answers $.state only inside hooks, so writes are
 * captured through a stub of the state write.
 */
import type {
    On,
    ReplyStats,
    StepState,
    TurnStepChunk,
    TurnStepResult,
} from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

interface StateWrite {
    key: string;
    value: unknown;
}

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

interface StubOptions {
    initial?: Record<string, unknown>;
    elapsedMs?: number;
    failFirstStepWrite?: boolean;
}

function stubStep(
    on: On,
    result: TurnStepResult,
    options: StubOptions = {},
): { writes: StateWrite[] } {
    const writes: StateWrite[] = [];
    const clock = mock.clock(on, { now: 5000 });
    let hasFailed = options.failFirstStepWrite !== true;
    on('turn.step', async function* () {
        await clock.advance(options.elapsedMs ?? 0);
        yield* CHUNKS;
        return result;
    });
    const held = new Map<string, unknown>(
        Object.entries(options.initial ?? {}),
    );
    on('state.get', (_api, e) => {
        const key = (e as unknown as StateWrite).key;
        return { value: { value: held.get(key), version: 1 } };
    });
    on('state.set', (_api, e) => {
        const write = e as unknown as StateWrite;
        if (!hasFailed && write.key === 'step') {
            hasFailed = true;
            throw new Error('state is down');
        }
        held.set(write.key, write.value);
        writes.push(write);
        return { value: { isSet: true, version: 1 } };
    });
    return { writes };
}

function stepWrites(writes: StateWrite[]): StepState[] {
    return writes
        .filter((w) => w.key === 'step')
        .map((w) => w.value as StepState);
}

async function runStep($: Engine, agentId?: string): Promise<TurnStepResult> {
    const stream = $.turn.step({
        turnId: 't1',
        index: 2,
        model: 'claude-test-model',
        messageCount: 1,
        agentId,
    });
    let step = await stream.next();
    while (step.done !== true) {
        step = await stream.next();
    }
    return step.value;
}

describe('collectStep', () => {
    test('walks the phases and ends idle', async ($, on) => {
        const { writes } = stubStep(on, RESULT);
        await runStep($);
        const phases = stepWrites(writes).map((s) => s.phase);
        expect(phases).toContain('thinking');
        expect(phases).toContain('writing');
        expect(phases).toContain('tool');
        expect(phases.at(-1)).toBe('idle');
    });

    test('records usage by lifetime and the request count', async ($, on) => {
        const { writes } = stubStep(on, RESULT);
        await runStep($);
        const final = stepWrites(writes).at(-1);
        expect(final?.requestCount).toBe(1);
        expect(final?.totals).toEqual({
            input: 10,
            cacheRead: 300,
            cacheWrite5m: 15,
            cacheWrite1h: 25,
            output: 20,
        });
        expect(final?.requests).toHaveLength(1);
        expect(final?.isThinking).toBe(true);
    });

    test('appends one reply keyed by turn and step index', async ($, on) => {
        const { writes } = stubStep(on, RESULT);
        await runStep($);
        const replies = writes.filter((w) => w.key === 'replies');
        const list = replies.at(-1)?.value as ReplyStats[];
        expect(list).toHaveLength(1);
        expect(list[0]?.key).toBe('0:2');
        expect(list[0]?.usage.output).toBe(20);
    });

    test('a main step moves the pending row ids onto its reply', async ($, on) => {
        const { writes } = stubStep(on, RESULT, {
            initial: { pendingRows: ['r1', 'r2'] },
        });
        await runStep($);
        const list = writes.filter((w) => w.key === 'replies').at(-1)
            ?.value as ReplyStats[];
        expect(list[0]?.rows).toEqual(['r1', 'r2']);
        expect(
            writes.filter((w) => w.key === 'pendingRows').at(-1)?.value,
        ).toEqual([]);
    });

    test('a reply with no pending rows has an empty rows list', async ($, on) => {
        const { writes } = stubStep(on, RESULT);
        await runStep($);
        const list = writes.filter((w) => w.key === 'replies').at(-1)
            ?.value as ReplyStats[];
        expect(list[0]?.rows).toEqual([]);
    });

    test('a subagent step leaves the pending row ids alone', async ($, on) => {
        const { writes } = stubStep(on, RESULT, {
            initial: { pendingRows: ['r1'] },
        });
        await runStep($, 'agent-1');
        const list = writes.filter((w) => w.key === 'replies').at(-1)
            ?.value as ReplyStats[];
        expect(list[0]?.rows).toEqual([]);
        expect(writes.some((w) => w.key === 'pendingRows')).toBe(false);
    });

    test('a failed opening update still counts API time from the real start', async ($, on) => {
        const { writes } = stubStep(on, RESULT, {
            elapsedMs: 250,
            failFirstStepWrite: true,
        });
        await runStep($);
        expect(stepWrites(writes).at(-1)?.apiMs).toBe(250);
    });

    test('returns the result it received', async ($, on) => {
        stubStep(on, RESULT);
        expect(await runStep($)).toEqual(RESULT);
    });

    test('a subagent step adds usage and keeps the main facts', async ($, on) => {
        const { writes } = stubStep(on, RESULT);
        await runStep($, 'agent-1');
        const final = stepWrites(writes).at(-1);
        expect(final?.requestCount).toBe(1);
        expect(final?.totals.output).toBe(20);
        expect(final?.requests[0]?.agentId).toBe('agent-1');
        expect(final?.last).toBeNull();
        expect(final?.lastRequestAt).toBeNull();
    });

    test('a subagent step chunks leave the main phase and flags alone', async ($, on) => {
        const { writes } = stubStep(on, RESULT);
        await runStep($, 'agent-1');
        const steps = stepWrites(writes);
        expect(steps.length).toBeGreaterThan(0);
        for (const step of steps) {
            expect(step.phase).toBe('idle');
            expect(step.isThinking).toBe(false);
            expect(step.effort).toBeNull();
        }
    });

    test('a subagent reply carries its id in the key', async ($, on) => {
        const { writes } = stubStep(on, RESULT);
        await runStep($, 'agent-1');
        const replies = writes.filter((w) => w.key === 'replies');
        const list = replies.at(-1)?.value as ReplyStats[];
        expect(list[0]?.key).toBe('agent-1:2');
        expect(list[0]?.agentId).toBe('agent-1');
    });
});
