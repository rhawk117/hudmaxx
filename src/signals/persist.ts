/**
 * Persistence: after a clear, resume or fork the persisted keys of the picked
 * scope are read back into state. When a turn completes, every persisted piece of state is
 * written to the store under its own key, in this session's own scope, and a
 * latest pointer names that scope. Scopes beyond the newest few are removed.
 * The store is shared by all sessions and has no atomic update, so nothing is
 * ever rewritten as one collection.
 */
import type { Args, EngineInterface } from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { createState, defaults } from '../adapter/state';
import type { HudState as State, Slot } from '../adapter/state';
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

let scope: string | null = null;

export async function writeSnapshot($: EngineInterface): Promise<void> {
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
}

const RELOAD_SOURCES: readonly string[] = ['clear', 'resume', 'fork'];

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasExpectedKind(stored: unknown, fallback: unknown): boolean {
    if (Array.isArray(fallback)) {
        return Array.isArray(stored);
    }
    return isPlainObject(fallback) && isPlainObject(stored);
}

export function pickScope(
    own: string,
    // eslint-disable-next-line no-restricted-syntax -- FBT001: signature fixed by the reload interface
    hasOwn: boolean,
    latest: unknown,
): string | null {
    if (hasOwn) {
        return own;
    }
    if (!isPlainObject(latest)) {
        return null;
    }
    const named = latest.scope;
    if (typeof named !== 'string' || named === '') {
        return null;
    }
    return named;
}

async function findScope(deps: PersistDeps): Promise<string | null> {
    const own = scope ?? '';
    let hasOwn = false;
    if (own !== '') {
        const held = await deps.store.get(snapshotKey(own, PERSISTED_KEYS[0]));
        hasOwn = held !== null;
    }
    const latest = await deps.store.get<unknown>(LATEST_KEY);
    return pickScope(own, hasOwn, latest);
}

async function readKey(
    deps: PersistDeps,
    picked: string,
    key: (typeof PERSISTED_KEYS)[number],
): Promise<void> {
    try {
        const stored = await deps.store.get<unknown>(snapshotKey(picked, key));
        if (!hasExpectedKind(stored, defaults[key])) {
            return;
        }
        const slot = deps.state[key] as unknown as Slot<unknown>;
        await slot.update(() => stored);
    } catch {
        // NOTE:: one unreadable key must not stop the others.
    }
}

async function clearPaneFlags(deps: PersistDeps): Promise<void> {
    await deps.state.pane.update((current) => ({
        ...current,
        isOpen: false,
        isPlaced: null,
    }));
}

export async function reloadSnapshot(
    $: EngineInterface,
    e: Args<'classic.SessionStart'>,
): Promise<void> {
    try {
        if (!RELOAD_SOURCES.includes(e.source)) {
            return;
        }
        const deps = createDeps($);
        const picked = await findScope(deps);
        if (picked === null) {
            return;
        }
        for (const key of PERSISTED_KEYS) {
            await readKey(deps, picked, key);
        }
        if (e.source === 'resume') {
            await clearPaneFlags(deps);
        }
    } catch {
        // NOTE:: a reload that fails must never break the session.
    }
}
