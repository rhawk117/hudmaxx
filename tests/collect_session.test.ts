/**
 * Session collector: a session start leaves the version, model id, session
 * name and start time in state. The core runs against in-memory deps, so no
 * engine stub is involved.
 */
import type { Args } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import { recordSessionStartWith } from '../src/signals/collect_session';
import { createFakeDeps } from './support/fake_deps';

const VERSION = '2.1.332';
const MODEL_ID = 'claude-test-model';
const START = 7_000;

/* eslint-disable @typescript-eslint/naming-convention -- the hook input's field names are the engine's */
const START_EVENT: Args<'classic.SessionStart'> = {
    hook_event_name: 'SessionStart',
    session_id: 's1',
    transcript_path: '/tmp/s1.jsonl',
    cwd: '/tmp',
    source: 'startup',
};
/* eslint-enable @typescript-eslint/naming-convention */

function sessionDeps(): ReturnType<typeof createFakeDeps> {
    return createFakeDeps({
        now: START,
        session: {
            version: () => Promise.resolve({ version: VERSION }),
            model: () => Promise.resolve(MODEL_ID),
        },
    });
}

describe('collectSession', () => {
    test('records version, model and session name on session start', async () => {
        const deps = sessionDeps();
        await recordSessionStartWith(deps, {
            ...START_EVENT,
            // eslint-disable-next-line @typescript-eslint/naming-convention -- session_title is the engine's field name
            session_title: 'my session',
        });
        const facts = await deps.state.session.get();
        expect(facts.version).toBe(VERSION);
        expect(facts.model).toBe(MODEL_ID);
        expect(facts.sessionName).toBe('my session');
        expect(facts.startedAt).toBe(START);
        expect(facts.isFastMode).toBeNull();
    });

    test('leaves the name null when the event carries none', async () => {
        const deps = sessionDeps();
        await recordSessionStartWith(deps, START_EVENT);
        expect((await deps.state.session.get()).sessionName).toBeNull();
    });
});
