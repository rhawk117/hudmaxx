/**
 * Cache-miss toast: a step whose request rewrites the cache raises one toast
 * with the cause and the tokens rewritten, and a later ordinary step does not
 * announce the same miss again. State writes and toasts are captured by stubs.
 */
import type { On, TurnStepResult } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

interface StateWrite {
    key: string;
    value: unknown;
}

function resultOf(
    index: number,
    cacheRead: number,
    cacheWrite: number,
): TurnStepResult {
    return {
        turnId: 't1',
        index,
        answer: 'hi',
        toolUses: [],
        stopReason: 'end_turn',
        usage: {
            /* eslint-disable @typescript-eslint/naming-convention -- the engine's field names */
            input_tokens: 10,
            output_tokens: 20,
            cache_read_input_tokens: cacheRead,
            cache_creation_input_tokens: cacheWrite,
            ephemeral_5m_input_tokens: cacheWrite,
            ephemeral_1h_input_tokens: 0,
            /* eslint-enable @typescript-eslint/naming-convention */
            model: 'claude-test-model',
        },
    } as unknown as TurnStepResult;
}

function stubEngine(on: On, results: TurnStepResult[]): { toasts: string[] } {
    const toasts: string[] = [];
    const queue = [...results];
    mock.clock(on);
    on('turn.step', async function* () {
        yield* await Promise.resolve([]);
        return queue.shift();
    });
    const held = new Map<string, unknown>();
    on('state.get', (_api, e) => {
        const key = (e as unknown as StateWrite).key;
        return { value: { value: held.get(key), version: 1 } };
    });
    on('state.set', (_api, e) => {
        const write = e as unknown as StateWrite;
        held.set(write.key, write.value);
        return { value: { isSet: true, version: 1 } };
    });
    on('ui.toast', (_api, e) => {
        toasts.push((e as unknown as { text: string }).text);
        return { value: undefined };
    });
    return { toasts };
}

async function runStep($: Engine, index: number): Promise<void> {
    const stream = $.turn.step({
        turnId: 't1',
        index,
        model: 'claude-test-model',
        messageCount: 1,
    });
    let step = await stream.next();
    while (step.done !== true) {
        step = await stream.next();
    }
}

describe('toastMiss', () => {
    test('announces a miss once with cause and tokens rewritten', async ($, on) => {
        const seen = stubEngine(on, [
            resultOf(0, 0, 100),
            resultOf(1, 0, 5000),
            resultOf(2, 5000, 0),
        ]);
        await runStep($, 0);
        expect(seen.toasts).toHaveLength(0);
        await runStep($, 1);
        expect(seen.toasts).toEqual(['cache miss (invalidated): 5k rewritten']);
        await runStep($, 2);
        expect(seen.toasts).toHaveLength(1);
    });
});
