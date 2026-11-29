/**
 * Cache-miss toast: a step whose request rewrites the cache raises one toast
 * with the cause and the tokens rewritten, and a later ordinary step does not
 * announce the same miss again. The core runs against the in-memory state; one
 * wiring test goes through the kit, which answers $.state only inside hooks,
 * so it stubs the state calls.
 */
import type { On, TurnStepResult } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import { announceCacheMissWith } from '../src/surfaces/toasts';
import type { ToastDeps } from '../src/surfaces/toasts';
import { createFakeState } from './support/fake_state';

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

function createToastDeps(now: number): {
    deps: ToastDeps;
    toasts: string[];
} {
    const toasts: string[] = [];
    const deps: ToastDeps = {
        state: createFakeState(),
        ui: { toast: (text) => void toasts.push(text) },
        clock: { now: () => Promise.resolve(now) },
    };
    return { deps, toasts };
}

function sample(at: number, cacheRead: number, cacheWrite: number) {
    return {
        at,
        agentId: null,
        model: null,
        apiMs: 0,
        input: 0,
        output: 0,
        cacheRead,
        cacheWrite5m: cacheWrite,
        cacheWrite1h: 0,
    };
}

describe('announceCacheMissWith', () => {
    test('announces a miss once with cause and tokens rewritten', async () => {
        const { deps, toasts } = createToastDeps(1000);
        const requests = [sample(1, 0, 100)];
        await deps.state.step.update((step) => ({ ...step, requests }));
        await announceCacheMissWith(deps);
        expect(toasts).toHaveLength(0);
        requests.push(sample(2, 0, 5000));
        await deps.state.step.update((step) => ({ ...step, requests }));
        await announceCacheMissWith(deps);
        expect(toasts).toEqual(['cache miss (invalidated): 5k rewritten']);
        requests.push(sample(3, 5000, 0));
        await deps.state.step.update((step) => ({ ...step, requests }));
        await announceCacheMissWith(deps);
        expect(toasts).toHaveLength(1);
    });
});

describe('toastMiss wiring', () => {
    test('a missing step raises one toast with cause and tokens', async ($, on) => {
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
