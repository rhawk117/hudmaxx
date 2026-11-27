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

describe('persist', () => {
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
