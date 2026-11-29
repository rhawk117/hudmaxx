/**
 * Persistent store adapter: the one place the plugin's $.store is reached.
 * Each item lives under its own key, so no collection is ever rewritten under
 * one key (the store is shared by all sessions and is not atomic).
 */
import type { EngineInterface } from 'claude-code';

export interface Store {
    get: <T>(key: string) => Promise<T | null>;
    put: (key: string, value: unknown) => Promise<void>;
    list: (prefix: string) => Promise<string[]>;
    remove: (key: string) => Promise<void>;
}

export function createStore($: Pick<EngineInterface, 'store'>): Store {
    async function get<T>(key: string): Promise<T | null> {
        const value = await $.store.get(key);
        if (value === undefined) {
            return null;
        }
        return value as T;
    }

    function put(key: string, value: unknown): Promise<void> {
        return $.store.set(key, value);
    }

    async function list(prefix: string): Promise<string[]> {
        const keys = await $.store.keys();
        return keys.filter((key) => key.startsWith(prefix));
    }

    function remove(key: string): Promise<void> {
        return $.store.delete(key);
    }

    return { get, put, list, remove };
}
