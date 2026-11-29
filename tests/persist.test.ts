/**
 * Persistence: a completed turn leaves one store key per persisted atom plus
 * a stamp, all under the running session's id, and scopesToPrune names the
 * oldest scopes beyond the number kept. Driven through the kit's store and
 * clock.
 */
import type { Args, EngineInterface, On, TurnCompleteInput } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import {
    KEEP_SCOPES,
    PERSISTED_KEYS,
    STAMP_KEY,
    reloadSnapshotWith,
    scopesToPrune,
    snapshotKey,
    writeSnapshotWith,
} from '../src/signals/persist';
import { createFakeDeps } from './support/fake_deps';

// NOTE:: the cores use the host only to log a guarded step's failure
const HOST = { ui: { log: () => undefined } } as unknown as Pick<
    EngineInterface,
    'ui'
>;

type StartInput = Parameters<Engine['classic']['SessionStart']>[0];

function startEvent(
    source: 'resume' | 'clear' | 'fork',
    id: string,
): StartInput {
    const event: StartInput = {
        source,
        // eslint-disable-next-line @typescript-eslint/naming-convention -- session_id is the engine's field name
        session_id: id,
    };
    return event;
}

const COMPLETE: TurnCompleteInput = {
    answer: '',
    durationMs: 1,
    isAborted: false,
    turnId: 't1',
    reason: 'answer',
};

interface StoreWrite {
    key: string;
    value: unknown;
}

function stubTurn(on: On): Map<string, unknown> {
    const held = new Map<string, unknown>();
    mock.clock(on);
    on('store.set', (_api, e) => {
        const write = e as unknown as StoreWrite;
        held.set(write.key, write.value);
        return { value: undefined };
    });
    on('store.keys', () => ({ value: [...held.keys()] }));
    on('store.delete', () => ({ value: undefined }));
    on('turn.start', (_api, e) => ({ turnId: e.turnId }));
    on('turn.complete', () => ({ text: '' }));
    on('session.id', () => ({ value: 'sess-a' }));
    on('state.get', () => ({ value: { value: undefined, version: 0 } }));
    return held;
}

interface KeyEvent {
    key: string;
}

function coreStart(
    source: 'resume' | 'clear',
    id: string,
): Args<'classic.SessionStart'> {
    /* eslint-disable @typescript-eslint/naming-convention -- the engine's field names */
    return {
        hook_event_name: 'SessionStart',
        session_id: id,
        transcript_path: '/tmp/s.jsonl',
        cwd: '/tmp',
        source,
    };
    /* eslint-enable @typescript-eslint/naming-convention */
}

describe('the persist cores', () => {
    test('a snapshot writes every atom and a stamp, and a resume reads them back with the pane closed', async () => {
        const deps = createFakeDeps({ now: 5000 });
        await deps.state.pane.update(() => ({
            tab: 'cache',
            isOpen: true,
            isPlaced: true,
        }));
        await writeSnapshotWith(deps, HOST, 'sess-a');
        expect(deps.stored.get(snapshotKey('sess-a', STAMP_KEY))).toBe(5000);
        expect(deps.stored.size).toBe(PERSISTED_KEYS.length + 1);

        const fresh = createFakeDeps();
        for (const [key, value] of deps.stored) {
            await fresh.store.put(key, value);
        }
        await reloadSnapshotWith(fresh, HOST, coreStart('resume', 'sess-a'));
        expect(await fresh.state.pane.get()).toEqual({
            tab: 'cache',
            isOpen: false,
            isPlaced: null,
        });
        expect(await fresh.state.persist.get()).toEqual({
            sessionId: 'sess-a',
        });
    });

    test('a stored value of the wrong kind leaves the atom at its default', async () => {
        const deps = createFakeDeps();
        const before = await deps.state.pane.get();
        await deps.store.put(snapshotKey('s', PERSISTED_KEYS[0]), {});
        await deps.store.put(snapshotKey('s', 'pane'), 'not an object');
        await reloadSnapshotWith(deps, HOST, coreStart('clear', 's'));
        expect(await deps.state.pane.get()).toEqual(before);
    });
});

describe('persist', () => {
    test('a resume keeps the saved tab and the first turn start places the pane', async ($, on) => {
        const values = new Map<string, unknown>();
        mock.clock(on);
        mock.store(on, {
            [snapshotKey('old', 'turn')]: { number: 2 },
            [snapshotKey('old', 'pane')]: {
                tab: 'cache',
                isOpen: true,
                isPlaced: true,
            },
        });
        on('classic.SessionStart', () => ({}));
        on('session.version', () => ({ value: { version: '1' } }));
        on('session.model', () => ({ value: 'm' }));
        on('turn.start', () => ({ turnId: 't1' }));
        on('state.get', (_api, e) => {
            const { key } = e as unknown as KeyEvent;
            return { value: { value: values.get(key), version: 1 } };
        });
        on('state.set', (_api, e) => {
            const event = e as unknown as KeyEvent & { value: unknown };
            values.set(event.key, event.value);
            return { value: { isSet: true, version: 1 } };
        });
        await $.classic.SessionStart(startEvent('resume', 'old'));
        expect(values.get('pane')).toEqual({
            tab: 'cache',
            isOpen: false,
            isPlaced: null,
        });
        await $.turn.start({ text: 'hi', turnId: 't1' });
        expect(values.get('pane')).toEqual({
            tab: 'cache',
            isOpen: true,
            isPlaced: true,
        });
    });

    test('a completed turn writes one key per atom under the session id and no shared pointer', async ($, on) => {
        const held = stubTurn(on);
        await $.turn.start({ text: 'hi', turnId: 't1' });
        await $.turn.complete(COMPLETE);

        const keys = [...held.keys()];
        for (const key of PERSISTED_KEYS) {
            expect(keys).toContain(snapshotKey('sess-a', key));
        }
        expect(keys).toContain(snapshotKey('sess-a', STAMP_KEY));
        expect(keys).toHaveLength(PERSISTED_KEYS.length + 1);
        expect(keys.every((key) => key.startsWith('snap/sess-a/'))).toBe(true);
    });

    test('scopesToPrune names the oldest scopes beyond the kept ones', () => {
        const scopes = Array.from(
            { length: 22 },
            (_unused, i) => `id-${String(i)}`,
        );
        const stamps = scopes
            .map((scope, i) => ({ scope, at: 1000 + i }))
            .reverse();
        expect(scopesToPrune(stamps, KEEP_SCOPES)).toEqual(scopes.slice(0, 2));
        expect(scopesToPrune(stamps, 30)).toEqual([]);
    });
});
