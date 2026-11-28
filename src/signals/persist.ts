/**
 * Persistence: after a clear, resume or fork the persisted keys of the picked
 * scope are read back into state. When a turn completes, every persisted piece of state is
 * written to the store under its own key, in this session's own scope, and a
 * latest pointer names that scope. Scopes beyond the newest few are removed.
 * The store is shared by all sessions and has no atomic update, so nothing is
 * ever rewritten as one collection.
 */
import type { Args, EngineInterface } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';
import { guarded } from '../adapter/guard';
import { defaults } from '../adapter/state';
import type { Slot } from '../adapter/state';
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

export type PersistDeps = Pick<Deps, 'state' | 'store' | 'clock'>;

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

async function writeKeys(
    deps: PersistDeps,
    $: EngineInterface,
    scope: string,
): Promise<void> {
    for (const key of PERSISTED_KEYS) {
        await guarded($, `writeKey ${key}`, async () => {
            const value = await deps.state[key].get();
            await deps.store.put(snapshotKey(scope, key), value);
        });
    }
}

async function prune(store: Store, $: EngineInterface): Promise<void> {
    const keys = await store.list(SNAP_PREFIX);
    const doomed = new Set(scopesToPrune(keys, KEEP_SCOPES));
    for (const key of keys) {
        const scope = scopeOf(key);
        if (scope !== null && doomed.has(scope)) {
            await guarded($, `prune ${key}`, () => store.remove(key));
        }
    }
}

let scope: string | null = null;

export async function writeSnapshotWith(
    deps: PersistDeps,
    $: EngineInterface,
): Promise<void> {
    const at = await deps.clock.now();
    scope ??= at.toString(RADIX);
    await writeKeys(deps, $, scope);
    await deps.store.put(LATEST_KEY, { scope, at });
    await prune(deps.store, $);
}

export async function writeSnapshot($: EngineInterface): Promise<void> {
    await writeSnapshotWith(createDeps($), $);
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

async function readKeys(
    deps: PersistDeps,
    $: EngineInterface,
    picked: string,
): Promise<void> {
    for (const key of PERSISTED_KEYS) {
        await guarded($, `readKey ${key}`, async () => {
            const stored = await deps.store.get<unknown>(
                snapshotKey(picked, key),
            );
            if (!hasExpectedKind(stored, defaults[key])) {
                return;
            }
            const slot = deps.state[key] as unknown as Slot<unknown>;
            await slot.update(() => stored);
        });
    }
}

async function clearPaneFlags(deps: PersistDeps): Promise<void> {
    await deps.state.pane.update((current) => ({
        ...current,
        isOpen: false,
        isPlaced: null,
    }));
}

export async function reloadSnapshotWith(
    deps: PersistDeps,
    $: EngineInterface,
    e: Args<'classic.SessionStart'>,
): Promise<void> {
    if (!RELOAD_SOURCES.includes(e.source)) {
        return;
    }
    const picked = await findScope(deps);
    if (picked === null) {
        return;
    }
    await readKeys(deps, $, picked);
    if (e.source === 'resume') {
        await clearPaneFlags(deps);
    }
}

export async function reloadSnapshot(
    $: EngineInterface,
    e: Args<'classic.SessionStart'>,
): Promise<void> {
    await reloadSnapshotWith(createDeps($), $, e);
}
