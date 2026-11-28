/**
 * Tool collector: a tool call leaves its facts in the feed, a failing call
 * keeps its error text, a call in flight is listed as running, and the feed
 * stays bounded. The kit answers $.state only inside hooks, so writes are
 * captured through a stub of the state write.
 */
import type { On, ToolCall, ToolsState } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import { MAX_FEED } from '../src/adapter/state';
import { appendToFeed } from '../src/signals/collect_tools';

const START = 1_000;
const TOOK_MS = 250;
const EXTRA_CALLS = 5;
const LOOP_CALLS = 20;

interface StateWrite {
    key: string;
    value: unknown;
}

function stubTools(on: On): {
    latest: () => ToolsState | null;
    setTime: (ms: number) => void;
    nextWrite: () => Promise<void>;
    breakReads: () => void;
} {
    let isBroken = false;
    let now = START;
    let latest: ToolsState | null = null;
    let wake: () => void = () => undefined;
    const held = new Map<string, unknown>();
    on('turn.start', (_api, e) => ({ turnId: e.turnId }));
    on('clock.now', () => ({ value: now }));
    on('state.get', (_api, e) => {
        if (isBroken) {
            throw new Error('state read failed');
        }
        const key = (e as unknown as StateWrite).key;
        return { value: { value: held.get(key), version: 1 } };
    });
    on('state.set', (_api, e) => {
        const write = e as unknown as StateWrite;
        held.set(write.key, write.value);
        if (write.key === 'tools') {
            latest = write.value as ToolsState;
            wake();
        }
        return { value: { isSet: true, version: 1 } };
    });
    return {
        latest: () => latest,
        setTime: (ms) => {
            now = ms;
        },
        breakReads: () => {
            isBroken = true;
        },
        nextWrite: () =>
            new Promise<void>((resolve) => {
                wake = resolve;
            }),
    };
}

function firstCall(seen: { latest: () => ToolsState | null }): ToolCall {
    const entry = seen.latest()?.feed[0];
    if (entry === undefined) {
        throw new Error('no call in the feed');
    }
    return entry;
}

describe('collectTools', () => {
    test('records a finished call with its facts', async ($, on) => {
        const seen = stubTools(on);
        on('tool.call', () => {
            seen.setTime(START + TOOK_MS);
            return { result: 'ok' };
        });
        await $.tool.call({ tool: 'Bash', command: 'ls' });
        const entry = firstCall(seen);
        expect(entry.tool).toBe('Bash');
        expect(entry.target).toBe('ls');
        expect(entry.at).toBe(START);
        expect(entry.durationMs).toBe(TOOK_MS);
        expect(entry.status).toBe('ok');
        expect(entry.result).toBe('ok');
        expect(entry.error).toBeNull();
        expect(entry.agentId).toBeNull();
        expect(entry.fingerprint).not.toBe('');
        expect(seen.latest()?.fingerprints[entry.fingerprint]).toBe(1);
    });

    test('records a failing shell call and passes the result on', async ($, on) => {
        const seen = stubTools(on);
        const reply = { isError: true as const, result: null, text: 'exit 2' };
        on('tool.call', () => reply);
        const got = await $.tool.call({ tool: 'Bash', command: 'false' });
        expect(got).toEqual(reply);
        const entry = firstCall(seen);
        expect(entry.status).toBe('failed');
        expect(entry.error).toBe('exit 2');
    });

    test('strips the tool_use_error wrapper from a failed call', async ($, on) => {
        const seen = stubTools(on);
        const text = '<tool_use_error>File not found</tool_use_error>';
        on('tool.call', () => ({ isError: true as const, result: null, text }));
        await $.tool.call({ tool: 'Bash', command: 'cat x' });
        const entry = firstCall(seen);
        expect(entry.error).toBe('File not found');
        expect(entry.result).toBe('File not found');
        expect(entry.sinceTurnMs).toBeNull();
    });

    test('lists a call still in flight as running', async ($, on) => {
        const seen = stubTools(on);
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        on('tool.call', async () => {
            await gate;
            return { result: 'done' };
        });
        const written = seen.nextWrite();
        const pending = $.tool.call({ tool: 'Bash', command: 'sleep 1' });
        await written;
        expect(firstCall(seen).status).toBe('running');
        expect(firstCall(seen).durationMs).toBeNull();
        release();
        await pending;
        expect(firstCall(seen).status).toBe('ok');
    });

    test('keeps the feed bounded to the newest calls', async ($, on) => {
        const seen = stubTools(on);
        on('tool.call', () => ({ result: 'ok' }));
        await $.tool.call({ tool: 'Bash', command: 'echo one' });
        const [seeded] = seen.latest()?.feed ?? [];
        if (seeded === undefined) {
            throw new Error('no call in the feed');
        }
        let feed: ToolCall[] = [];
        for (let index = 0; index < MAX_FEED + EXTRA_CALLS; index += 1) {
            feed = appendToFeed(feed, { ...seeded, id: String(index) });
        }
        expect(feed).toHaveLength(MAX_FEED);
        expect(feed[0]?.id).toBe(String(EXTRA_CALLS));
        expect(feed.at(-1)?.id).toBe(String(MAX_FEED + EXTRA_CALLS - 1));
    });

    test('resets fingerprint counts for a new turn', async ($, on) => {
        const seen = stubTools(on);
        on('tool.call', () => ({ result: 'ok' }));
        await $.tool.call({ tool: 'Bash', command: 'ls' });
        await $.tool.call({ tool: 'Bash', command: 'ls' });
        const print = firstCall(seen).fingerprint;
        expect(seen.latest()?.fingerprints[print]).toBe(2);
        await $.turn.start({ text: 'hi', turnId: 't1' });
        expect(seen.latest()?.fingerprints).toEqual({});
        await $.tool.call({ tool: 'Bash', command: 'ls' });
        expect(seen.latest()?.fingerprints[print]).toBe(1);
    });

    test('clears the loop fact when a turn starts', async ($, on) => {
        const seen = stubTools(on);
        on('tool.call', () => ({ result: 'ok' }));
        for (let index = 0; index < LOOP_CALLS; index += 1) {
            await $.tool.call({ tool: 'Bash', command: 'ls' });
        }
        expect(seen.latest()?.loop).not.toBeNull();
        await $.turn.start({ text: 'hi', turnId: 't1' });
        expect(seen.latest()?.loop).toBeNull();
        expect(seen.latest()?.fingerprints).toEqual({});
    });

    test('leaves the reply unchanged when the bookkeeping throws', async ($, on) => {
        const seen = stubTools(on);
        const reply = { result: 'fine' };
        on('tool.call', () => reply);
        seen.breakReads();
        const got = await $.tool.call({ tool: 'Bash', command: 'ls' });
        expect(got).toEqual(reply);
    });
});
