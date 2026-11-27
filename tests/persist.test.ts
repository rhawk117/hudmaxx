/**
 * Persistence: a completed turn leaves one store key per persisted atom plus
 * the latest pointer, and scopesToPrune names the oldest scopes beyond the
 * number kept. Driven through the kit's store and clock.
 */
import type { On, TurnCompleteInput } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

import {
    KEEP_SCOPES,
    LATEST_KEY,
    PERSISTED_KEYS,
    scopesToPrune,
    snapshotKey,
} from '../src/signals/persist';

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
    on('state.get', () => ({ value: { value: undefined, version: 0 } }));
    return held;
}

interface KeyEvent {
    key: string;
}

describe('persist', () => {
    test('a resume keeps the saved tab and the first turn start places the pane', async ($, on) => {
        const values = new Map<string, unknown>();
        let opens = 0;
        mock.clock(on);
        mock.store(on, {
            [LATEST_KEY]: { scope: 'old', at: 1 },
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
        on('ui.open', () => {
            opens += 1;
            return { value: { isPlaced: true } };
        });
        on('state.get', (_api, e) => {
            const { key } = e as unknown as KeyEvent;
            return { value: { value: values.get(key), version: 1 } };
        });
        on('state.set', (_api, e) => {
            const event = e as unknown as KeyEvent & { value: unknown };
            values.set(event.key, event.value);
            return { value: { isSet: true, version: 1 } };
        });
        await $.classic.SessionStart({ source: 'resume' });
        expect(opens).toBe(0);
        await $.turn.start({ text: 'hi', turnId: 't1' });
        expect(opens).toBe(1);
        expect(values.get('pane')).toEqual({
            tab: 'cache',
            isOpen: true,
            isPlaced: true,
        });
    });

    test('a completed turn writes one key per atom and the latest pointer', async ($, on) => {
        const held = stubTurn(on);
        await $.turn.start({ text: 'hi', turnId: 't1' });
        await $.turn.complete(COMPLETE);

        const keys = [...held.keys()];
        expect(keys).toContain(LATEST_KEY);
        const pointer = held.get(LATEST_KEY) as { scope: string };
        for (const key of PERSISTED_KEYS) {
            expect(keys).toContain(snapshotKey(pointer.scope, key));
        }
        expect(keys).toHaveLength(PERSISTED_KEYS.length + 1);
    });

    test('scopesToPrune names the oldest scopes beyond the kept ones', () => {
        const scopes = Array.from({ length: 22 }, (_unused, i) =>
            (1000 + i).toString(36),
        );
        const keys = scopes
            .flatMap((scope) => [
                snapshotKey(scope, 'turn'),
                snapshotKey(scope, 'step'),
            ])
            .reverse();
        keys.push(LATEST_KEY);
        expect(scopesToPrune(keys, KEEP_SCOPES)).toEqual(scopes.slice(0, 2));
        expect(scopesToPrune(keys, 30)).toEqual([]);
    });
});
