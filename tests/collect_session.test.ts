/**
 * Session collector: a session start event leaves the version, model id,
 * session name and start time in state. The kit answers $.state only inside
 * hooks, so the writes are captured through a stub of the state write.
 */
import type { On, SessionState } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

const VERSION = '2.1.332';
const MODEL_ID = 'claude-test-model';

interface SessionWrite {
    value: SessionState;
}

function stubSession(on: On): { written: () => SessionState | null } {
    let last: SessionState | null = null;
    mock.clock(on);
    on('classic.SessionStart', () => ({}));
    on('session.version', () => ({ value: { version: VERSION } }));
    on('session.model', () => ({ value: MODEL_ID }));
    on('state.set', (_api, e) => {
        last = (e as unknown as SessionWrite).value;
        return { value: { isSet: true, version: 1 } };
    });
    return { written: () => last };
}

describe('collectSession', () => {
    test('records version, model and session name on session start', async ($, on) => {
        const seen = stubSession(on);
        await $.classic.SessionStart({
            source: 'startup',
            // eslint-disable-next-line @typescript-eslint/naming-convention -- session_title is the engine's field name
            session_title: 'my session',
        });
        const facts = seen.written();
        expect(facts?.version).toBe(VERSION);
        expect(facts?.model).toBe(MODEL_ID);
        expect(facts?.sessionName).toBe('my session');
        expect(facts?.startedAt).not.toBeNull();
        expect(facts?.isFastMode).toBeNull();
    });

    test('leaves the name null when the event carries none', async ($, on) => {
        const seen = stubSession(on);
        await $.classic.SessionStart({ source: 'startup' });
        expect(seen.written()?.sessionName).toBeNull();
    });
});
