/**
 * Tool collector: a tool call leaves its facts in the feed, a failing call
 * keeps its error text, a call in flight is listed as running, and the feed
 * stays bounded. The exported cores run on the in-memory fake state; one
 * kit-driven test per event proves the hub wiring.
 */
import type { Args, On, ToolCall, ToolsState } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import { MAX_FEED } from '../src/adapter/state';
import { DEFAULT_CONFIG } from '../src/signals/config';
import {
    appendToFeed,
    beginToolCallWith,
    finishToolCallWith,
    resetToolLoopWith,
} from '../src/signals/collect_tools';
import type { ToolsDeps } from '../src/signals/collect_tools';
import { createFakeState } from './support/fake_state';

const START = 1_000;
const TOOK_MS = 250;
const EXTRA_CALLS = 5;
const LOOP_CALLS = 20;

interface StateWrite {
    key: string;
    value: unknown;
}

interface Rig {
    deps: ToolsDeps;
    setTime: (ms: number) => void;
}

function createRig(): Rig {
    let now = START;
    const deps: ToolsDeps = {
        state: createFakeState(),
        clock: {
            now: () => Promise.resolve(now),
            every: () => () => undefined,
            after: () => () => undefined,
        },
    };
    return {
        deps,
        setTime: (ms) => {
            now = ms;
        },
    };
}

function bashEvent(command: string): Args<'tool.call'> {
    return { tool: 'Bash', ['tool_use_id']: 'use-1', command };
}

async function runCall(
    rig: Rig,
    command: string,
    reply: unknown = { result: 'ok' },
): Promise<void> {
    const open = await beginToolCallWith(
        rig.deps,
        bashEvent(command),
        DEFAULT_CONFIG,
    );
    rig.setTime(START + TOOK_MS);
    await finishToolCallWith(rig.deps, open, { kind: 'reply', reply });
}

async function firstCall(rig: Rig): Promise<ToolCall> {
    const { feed } = await rig.deps.state.tools.get();
    const entry = feed[0];
    if (entry === undefined) {
        throw new Error('no call in the feed');
    }
    return entry;
}

function captureTools(on: On): () => ToolsState | null {
    let latest: ToolsState | null = null;
    const held = new Map<string, unknown>();
    on('turn.start', (_api, e) => ({ turnId: e.turnId }));
    on('clock.now', () => ({ value: START }));
    on('state.get', (_api, e) => {
        const key = (e as unknown as StateWrite).key;
        return { value: { value: held.get(key), version: 1 } };
    });
    on('state.set', (_api, e) => {
        const write = e as unknown as StateWrite;
        held.set(write.key, write.value);
        if (write.key === 'tools') {
            latest = write.value as ToolsState;
        }
        return { value: { isSet: true, version: 1 } };
    });
    return () => latest;
}

describe('collectTools cores', () => {
    test('records a finished call with its facts', async () => {
        const rig = createRig();
        await runCall(rig, 'ls');
        const entry = await firstCall(rig);
        expect(entry.tool).toBe('Bash');
        expect(entry.target).toBe('ls');
        expect(entry.at).toBe(START);
        expect(entry.durationMs).toBe(TOOK_MS);
        expect(entry.status).toBe('ok');
        expect(entry.result).toBe('ok');
        expect(entry.error).toBeNull();
        expect(entry.agentId).toBeNull();
        expect(entry.fingerprint).not.toBe('');
        const { fingerprints } = await rig.deps.state.tools.get();
        expect(fingerprints[entry.fingerprint]).toBe(1);
    });

    test('records a failing shell call with its error text', async () => {
        const rig = createRig();
        await runCall(rig, 'false', {
            isError: true,
            result: null,
            text: 'exit 2',
        });
        const entry = await firstCall(rig);
        expect(entry.status).toBe('failed');
        expect(entry.error).toBe('exit 2');
    });

    test('records a thrown tool as failed', async () => {
        const rig = createRig();
        const open = await beginToolCallWith(
            rig.deps,
            bashEvent('boom'),
            DEFAULT_CONFIG,
        );
        await finishToolCallWith(rig.deps, open, {
            kind: 'failure',
            error: new Error('<tool_use_error>denied</tool_use_error>'),
        });
        const entry = await firstCall(rig);
        expect(entry.status).toBe('failed');
        expect(entry.error).toBe('denied');
    });

    test('strips the tool_use_error wrapper from a failed call', async () => {
        const rig = createRig();
        const text = '<tool_use_error>File not found</tool_use_error>';
        await runCall(rig, 'cat x', { isError: true, result: null, text });
        const entry = await firstCall(rig);
        expect(entry.error).toBe('File not found');
        expect(entry.result).toBe('File not found');
        expect(entry.sinceTurnMs).toBeNull();
    });

    test('lists a call still in flight as running', async () => {
        const rig = createRig();
        const open = await beginToolCallWith(
            rig.deps,
            bashEvent('sleep 1'),
            DEFAULT_CONFIG,
        );
        expect((await firstCall(rig)).status).toBe('running');
        expect((await firstCall(rig)).durationMs).toBeNull();
        rig.setTime(START + TOOK_MS);
        await finishToolCallWith(rig.deps, open, {
            kind: 'reply',
            reply: { result: 'done' },
        });
        expect((await firstCall(rig)).status).toBe('ok');
    });

    test('settles nothing when the call never began', async () => {
        const rig = createRig();
        await finishToolCallWith(rig.deps, null, {
            kind: 'reply',
            reply: { result: 'ok' },
        });
        const { feed } = await rig.deps.state.tools.get();
        expect(feed).toEqual([]);
    });

    test('keeps the feed bounded to the newest calls', async () => {
        const rig = createRig();
        await runCall(rig, 'echo one');
        const seeded = await firstCall(rig);
        let feed: ToolCall[] = [];
        for (let index = 0; index < MAX_FEED + EXTRA_CALLS; index += 1) {
            feed = appendToFeed(feed, { ...seeded, id: String(index) });
        }
        expect(feed).toHaveLength(MAX_FEED);
        expect(feed[0]?.id).toBe(String(EXTRA_CALLS));
        expect(feed.at(-1)?.id).toBe(String(MAX_FEED + EXTRA_CALLS - 1));
    });

    test('counts repeated fingerprints and flags a loop', async () => {
        const rig = createRig();
        for (let index = 0; index < LOOP_CALLS; index += 1) {
            await runCall(rig, 'ls');
        }
        const { fingerprints, loop } = await rig.deps.state.tools.get();
        expect(Object.values(fingerprints)).toEqual([LOOP_CALLS]);
        expect(loop).not.toBeNull();
    });

    test('resetToolLoopWith clears fingerprints and the loop fact', async () => {
        const rig = createRig();
        for (let index = 0; index < LOOP_CALLS; index += 1) {
            await runCall(rig, 'ls');
        }
        await resetToolLoopWith(rig.deps);
        const { fingerprints, loop, feed } = await rig.deps.state.tools.get();
        expect(fingerprints).toEqual({});
        expect(loop).toBeNull();
        expect(feed.length).toBeGreaterThan(0);
    });
});

describe('collectTools wiring', () => {
    test('tool.call records the call and returns the reply unchanged', async ($, on) => {
        const latest = captureTools(on);
        const reply = { result: 'ok' };
        on('tool.call', () => reply);
        const got = await $.tool.call({ tool: 'Bash', command: 'ls' });
        expect(got).toEqual(reply);
        expect(latest()?.feed[0]?.status).toBe('ok');
    });

    test('turn.start clears the fingerprint counts and the loop fact', async ($, on) => {
        const latest = captureTools(on);
        on('tool.call', () => ({ result: 'ok' }));
        for (let index = 0; index < LOOP_CALLS; index += 1) {
            await $.tool.call({ tool: 'Bash', command: 'ls' });
        }
        expect(latest()?.loop).not.toBeNull();
        await $.turn.start({ text: 'hi', turnId: 't1' });
        expect(latest()?.loop).toBeNull();
        expect(latest()?.fingerprints).toEqual({});
    });
});
