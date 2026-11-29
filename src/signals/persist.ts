/**
 * Persistence: after a clear, resume or fork the persisted keys of one session
 * are read back into state. When a turn completes, every persisted piece of
 * state is written to the store under its own key, in the running session's
 * own scope. A reload reads the scope of the event's session id, else of the
 * session this window was last running, else nothing. A fork started from a new
 * terminal has neither, so it begins at zero. Scopes beyond the newest few are
 * removed. The store is shared by all sessions and has no atomic update, so
 * nothing is ever rewritten as one collection and no shared pointer is kept.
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

export const STAMP_KEY = 'at';
export const KEEP_SCOPES = 20;

const SNAP_PREFIX = 'snap/';

export type PersistDeps = Pick<Deps, 'state' | 'store' | 'clock'>;

/** Where a guarded step logs its failure. */
type LogHost = Pick<EngineInterface, 'ui'>;

export interface ScopeStamp {
    scope: string;
    at: number;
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

function scopesIn(keys: readonly string[]): string[] {
    const found = new Set<string>();
    for (const key of keys) {
        const scope = scopeOf(key);
        if (scope !== null) {
            found.add(scope);
        }
    }
    return [...found];
}

export function scopesToPrune(
    stamps: readonly ScopeStamp[],
    keep: number,
): string[] {
    const oldestFirst = [...stamps].sort((a, b) => a.at - b.at);
    const excess = Math.max(0, oldestFirst.length - keep);
    return oldestFirst.slice(0, excess).map((stamp) => stamp.scope);
}

async function writeKeys(
    deps: PersistDeps,
    $: LogHost,
    scope: string,
): Promise<void> {
    for (const key of PERSISTED_KEYS) {
        await guarded($, `writeKey ${key}`, async () => {
            const value = await deps.state[key].get();
            await deps.store.put(snapshotKey(scope, key), value);
        });
    }
}

async function readStamp(store: Store, scope: string): Promise<ScopeStamp> {
    const at = await store.get<unknown>(snapshotKey(scope, STAMP_KEY));
    return { scope, at: typeof at === 'number' ? at : 0 };
}

async function prune(store: Store, $: LogHost): Promise<void> {
    const keys = await store.list(SNAP_PREFIX);
    const scopes = scopesIn(keys);
    if (scopes.length <= KEEP_SCOPES) {
        return;
    }
    const stamps: ScopeStamp[] = [];
    for (const scope of scopes) {
        stamps.push(await readStamp(store, scope));
    }
    const doomed = new Set(scopesToPrune(stamps, KEEP_SCOPES));
    for (const key of keys) {
        const scope = scopeOf(key);
        if (scope !== null && doomed.has(scope)) {
            await guarded($, `prune ${key}`, () => store.remove(key));
        }
    }
}

async function rememberSession(
    deps: PersistDeps,
    eventId: string | undefined,
): Promise<void> {
    if (typeof eventId === 'string' && eventId !== '') {
        await deps.state.persist.update(() => ({ sessionId: eventId }));
    }
}

export async function writeSnapshotWith(
    deps: PersistDeps,
    $: LogHost,
    sessionId: string,
): Promise<void> {
    await writeKeys(deps, $, sessionId);
    await guarded($, 'rememberSession', () => rememberSession(deps, sessionId));
    await deps.store.put(
        snapshotKey(sessionId, STAMP_KEY),
        await deps.clock.now(),
    );
    await prune(deps.store, $);
}

export async function writeSnapshot($: EngineInterface): Promise<void> {
    const deps = createDeps($);
    await writeSnapshotWith(deps, $, await deps.session.id());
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

async function hasSnapshot(
    deps: PersistDeps,
    sessionId: string,
): Promise<boolean> {
    const held = await deps.store.get<unknown>(
        snapshotKey(sessionId, PERSISTED_KEYS[0]),
    );
    return held !== null;
}

async function findScope(
    deps: PersistDeps,
    eventId: string | undefined,
): Promise<string | null> {
    const { sessionId: last } = await deps.state.persist.get();
    for (const candidate of [eventId, last]) {
        if (
            typeof candidate === 'string' &&
            candidate !== '' &&
            (await hasSnapshot(deps, candidate))
        ) {
            return candidate;
        }
    }
    return null;
}

async function readKeys(
    deps: PersistDeps,
    $: LogHost,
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
    $: LogHost,
    e: Args<'classic.SessionStart'>,
): Promise<void> {
    if (!RELOAD_SOURCES.includes(e.source)) {
        return;
    }
    const picked = await findScope(deps, e.session_id);
    await rememberSession(deps, e.session_id);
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
