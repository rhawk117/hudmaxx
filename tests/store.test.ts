/**
 * Store adapter: an item written under its own key is read back and listed
 * by prefix; a key never written reads as null; remove drops one key only.
 * Driven through an in-memory stand-in for $.store.
 */
import type { EngineInterface } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import { createStore } from '../src/adapter/store';

type StoreHost = Pick<EngineInterface, 'store'>;

function createHost(): StoreHost {
    const held = new Map<string, unknown>();
    const store = {
        get: (key: string) => Promise.resolve(held.get(key)),
        set: (key: string, value: unknown) => {
            held.set(key, value);
            return Promise.resolve();
        },
        delete: (key: string) => {
            held.delete(key);
            return Promise.resolve();
        },
        keys: () => Promise.resolve([...held.keys()]),
    };
    return { store };
}

describe('store adapter', () => {
    test('an item written is read back and listed under its own key', async () => {
        const store = createStore(createHost());
        await store.put('answer:1', { text: 'one' });
        await store.put('answer:2', { text: 'two' });
        await store.put('other:1', 3);

        expect(await store.get('answer:1')).toEqual({ text: 'one' });
        expect(await store.list('answer:')).toEqual(['answer:1', 'answer:2']);
    });

    test('a key never written reads as null', async () => {
        const store = createStore(createHost());
        expect(await store.get('missing')).toBeNull();
    });

    test('remove drops only the named key', async () => {
        const store = createStore(createHost());
        await store.put('a:1', 1);
        await store.put('a:2', 2);
        await store.remove('a:1');

        expect(await store.get('a:1')).toBeNull();
        expect(await store.list('a:')).toEqual(['a:2']);
    });
});
