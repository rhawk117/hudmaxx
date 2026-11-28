/**
 * Loop toast: the third identical tool call in a turn raises one toast naming
 * the tool, a fourth does not announce again, and the same loop in a new turn
 * announces anew. The core runs against the in-memory state; one wiring test
 * goes through the kit, which answers $.state only inside hooks, so it stubs
 * the state calls.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import { announceLoopWith } from '../src/surfaces/toasts';
import type { ToastDeps } from '../src/surfaces/toasts';
import { createFakeState } from './support/fake_state';

interface StateWrite {
    key: string;
    value: unknown;
}

function stubEngine(on: On): { toasts: string[] } {
    const toasts: string[] = [];
    mock.clock(on);
    on('turn.start', (_api, e) => ({ turnId: e.turnId }));
    on('tool.call', () => ({ result: 'ok' }));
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

async function callTimes($: Engine, times: number): Promise<void> {
    for (let index = 0; index < times; index += 1) {
        await $.tool.call({ tool: 'Bash', command: 'ls' });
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

describe('announceLoopWith', () => {
    test('announces a loop once per turn', async () => {
        const { deps, toasts } = createToastDeps(0);
        await announceLoopWith(deps);
        expect(toasts).toHaveLength(0);
        await deps.state.tools.update((tools) => ({
            ...tools,
            loop: { tool: 'Bash', count: 3 },
        }));
        await deps.state.turn.update((turn) => ({ ...turn, number: 1 }));
        await announceLoopWith(deps);
        await announceLoopWith(deps);
        expect(toasts).toEqual([
            'loop: Bash called 3 times with the same input',
        ]);
        await deps.state.turn.update((turn) => ({ ...turn, number: 2 }));
        await announceLoopWith(deps);
        expect(toasts).toHaveLength(2);
    });
});

describe('toastLoop wiring', () => {
    test('the third identical tool call raises one toast', async ($, on) => {
        const seen = stubEngine(on);
        await $.turn.start({ text: 'go', turnId: 't1' });
        await callTimes($, 2);
        expect(seen.toasts).toHaveLength(0);
        await callTimes($, 1);
        expect(seen.toasts).toEqual([
            'loop: Bash called 3 times with the same input',
        ]);
        await callTimes($, 1);
        expect(seen.toasts).toHaveLength(1);
        await $.turn.start({ text: 'again', turnId: 't2' });
        await callTimes($, 3);
        expect(seen.toasts).toHaveLength(2);
    });
});
