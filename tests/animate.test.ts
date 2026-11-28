/**
 * Animate: a turn start leaves one frame timer that counts five times a
 * second, and a turn end or a session end cancels it. State writes are
 * captured through a stub of the state write.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

import { FRAME_MS } from '../src/signals/animate';

const SECOND_MS = 1000;
const FRAMES_PER_SECOND = SECOND_MS / FRAME_MS;

interface FrameWrite {
    value: { n?: number };
}

function stubFrames(on: On): {
    clock: ReturnType<typeof mock.clock>;
    writes: number[];
} {
    const writes: number[] = [];
    const clock = mock.clock(on, { now: 5000 });
    on('turn.start', (_api, e) => ({ turnId: e.turnId }));
    on('turn.complete', () => ({ text: '' }));
    on('session.end', () => ({ sessionId: 's1' }));
    on('store.set', () => ({ value: undefined }));
    on('store.keys', () => ({ value: [] }));
    on('store.delete', () => ({ value: undefined }));
    on('process.run', () => ({
        value: {
            exitCode: 0,
            stdout: '',
            stderr: '',
            isStdoutTruncated: false,
            isStderrTruncated: false,
        },
    }));
    on('state.get', () => ({ value: { value: undefined, version: 1 } }));
    on('state.set', (_api, e) => {
        const write = e as unknown as FrameWrite;
        if (typeof write.value.n === 'number') {
            writes.push(write.value.n);
        }
        return { value: { isSet: true, version: 1 } };
    });
    return { clock, writes };
}

describe('animate', () => {
    test('counts five frames in one second of a running turn', async ($, on) => {
        const seen = stubFrames(on);
        await $.turn.start({ text: 'hi', turnId: 't1' });
        await seen.clock.advance(SECOND_MS);
        expect(seen.writes).toHaveLength(FRAMES_PER_SECOND);
    });

    test('a second turn start does not double the rate', async ($, on) => {
        const seen = stubFrames(on);
        await $.turn.start({ text: 'hi', turnId: 't1' });
        await $.turn.start({ text: 'again', turnId: 't2' });
        await seen.clock.advance(SECOND_MS);
        expect(seen.writes).toHaveLength(FRAMES_PER_SECOND);
    });

    test('the turn end stops the counter', async ($, on) => {
        const seen = stubFrames(on);
        await $.turn.start({ text: 'hi', turnId: 't1' });
        await seen.clock.advance(FRAME_MS);
        await $.turn.complete({
            answer: '',
            durationMs: 1,
            isAborted: false,
            turnId: 't1',
            reason: 'answer',
        });
        const before = seen.writes.length;
        await seen.clock.advance(SECOND_MS);
        expect(seen.writes).toHaveLength(before);
    });

    test('the session end stops the counter', async ($, on) => {
        const seen = stubFrames(on);
        await $.turn.start({ text: 'hi', turnId: 't1' });
        await seen.clock.advance(FRAME_MS);
        await $.session.end({
            reason: 'other',
            sessionId: 's1',
            resume: { id: 's1' },
        });
        const before = seen.writes.length;
        await seen.clock.advance(SECOND_MS);
        expect(seen.writes).toHaveLength(before);
    });
});
