/**
 * Persistence: when a turn completes, every persisted piece of state is
 * written to the store under its own key, in this session's own scope, and a
 * latest pointer names that scope. Scopes beyond the newest few are removed.
 * The store is shared by all sessions and has no atomic update, so nothing is
 * ever rewritten as one collection.
 */
import type { EngineInterface, On } from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { createState } from '../adapter/state';
import type { HudState as State } from '../adapter/state';
import { createStore } from '../adapter/store';
import type { Store } from '../adapter/store';

export const PERSISTED_KEYS = [
    'turn',
    'step',
    'replies',
    'measure',
    'questions',
    'permission',
    'toasts',
    'pane',
] as const;

export const LATEST_KEY = 'snap-latest';
export const KEEP_SCOPES = 20;

const SNAP_PREFIX = 'snap/';
const RADIX = 36;

export interface PersistDeps {
    state: State;
    store: Store;
    clock: Clock;
}

function createDeps($: EngineInterface): PersistDeps {
    return {
        state: createState($),
        store: createStore($),
        clock: createClock($),
    };
}

export function snapshotKey(scope: string, key: string): string {
    return `${SNAP_PREFIX}${scope}/${key}`;
}

function scopeOf(key: string): string | null {
    if (!key.startsWith(SNAP_PREFIX)) {
        return null;
    }
    const rest = key.slice(SNAP_PREFIX.length);
    const slash = rest.indexOf('/');
    if (slash <= 0) {
        return null;
    }
    return rest.slice(0, slash);
}

function compareScopes(a: string, b: string): number {
    if (a.length !== b.length) {
        return a.length - b.length;
    }
    if (a < b) {
        return -1;
    }
    return a > b ? 1 : 0;
}

export function scopesToPrune(keys: readonly string[], keep: number): string[] {
    const found = new Set<string>();
    for (const key of keys) {
        const scope = scopeOf(key);
        if (scope !== null) {
            found.add(scope);
        }
    }
    const oldestFirst = [...found].sort(compareScopes);
    return oldestFirst.slice(0, Math.max(0, oldestFirst.length - keep));
}

async function writeKey(
    deps: PersistDeps,
    scope: string,
    key: (typeof PERSISTED_KEYS)[number],
): Promise<void> {
    try {
        const value = await deps.state[key].get();
        await deps.store.put(snapshotKey(scope, key), value);
    } catch {
        // NOTE:: one failed write must not stop the others.
    }
}

async function prune(store: Store): Promise<void> {
    const keys = await store.list(SNAP_PREFIX);
    const doomed = new Set(scopesToPrune(keys, KEEP_SCOPES));
    for (const key of keys) {
        const scope = scopeOf(key);
        if (scope !== null && doomed.has(scope)) {
            await store.remove(key).catch(() => undefined);
        }
    }
}

export function registerPersist(on: On): void {
    let scope: string | null = null;

    // NOTE:: the matcher keeps this hook distinct from the other collectors'.
    on('turn.complete', { isAborted: [true, false] }, async ($, e, next) => {
        const result = await next(e);
        try {
            const deps = createDeps($);
            const at = await deps.clock.now();
            scope ??= at.toString(RADIX);
            for (const key of PERSISTED_KEYS) {
                await writeKey(deps, scope, key);
            }
            await deps.store.put(LATEST_KEY, { scope, at });
            await prune(deps.store);
        } catch {
            // NOTE:: persistence must never break a turn.
        }
        return result;
    });
}
