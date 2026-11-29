/**
 * In-memory deps for collector tests: the fake state, a clock the test sets
 * by hand, a map-backed store, and a ui that keeps what it was asked to log
 * or toast. A collector
 * core takes these in place of createDeps($), so no engine stub is involved.
 */
import type { Clock } from '../../src/adapter/clock';
import type { Processes } from '../../src/adapter/process';
import type { Session } from '../../src/adapter/session';
import type { HudState } from '../../src/adapter/state';
import type { Store } from '../../src/adapter/store';
import type { Ui } from '../../src/adapter/ui';
import { createFakeState } from './fake_state';

export interface FakeDeps {
    state: HudState;
    clock: Clock;
    ui: Ui;
    session: Session;
    process: Processes;
    store: Store;
    /** What the store holds, by key. */
    stored: Map<string, unknown>;
    /** How many store gets ran. */
    storeReads: { count: number };
    logs: string[];
    toasts: string[];
    /** Sets what clock.now answers from here on. */
    setTime: (ms: number) => void;
}

function createFakeStore(): {
    store: Store;
    stored: Map<string, unknown>;
    storeReads: { count: number };
} {
    const stored = new Map<string, unknown>();
    const storeReads = { count: 0 };
    const store: Store = {
        get: <T>(key: string) => {
            storeReads.count += 1;
            return Promise.resolve((stored.get(key) as T | undefined) ?? null);
        },
        put: (key, value) => {
            stored.set(key, value);
            return Promise.resolve();
        },
        list: (prefix) =>
            Promise.resolve(
                [...stored.keys()].filter((key) => key.startsWith(prefix)),
            ),
        remove: (key) => {
            stored.delete(key);
            return Promise.resolve();
        },
    };
    return { store, stored, storeReads };
}

function notDrawn(): never {
    throw new Error('the fake ui does not draw');
}

export interface FakeOptions {
    now?: number;
    /** Session reads to answer; any left out reject. */
    session?: Partial<Session>;
    /** The process runner; by default no command can be started. */
    process?: Processes;
}

function noSession(): Promise<never> {
    return Promise.reject(new Error('the fake session was given no answer'));
}

export function createFakeDeps(options: FakeOptions = {}): FakeDeps {
    let now = options.now ?? 0;
    const logs: string[] = [];
    const toasts: string[] = [];
    const clock: Clock = {
        now: () => Promise.resolve(now),
        every: () => () => undefined,
        after: () => () => undefined,
    };
    const ui: Ui = {
        elements: notDrawn,
        line: notDrawn,
        oneLine: notDrawn,
        toast: (text) => {
            toasts.push(text);
        },
        log: (text) => {
            logs.push(text);
        },
    };
    const session: Session = {
        id: noSession,
        usage: noSession,
        version: noSession,
        model: noSession,
        ...options.session,
    };
    return {
        state: createFakeState(),
        clock,
        ui,
        session,
        process: options.process ?? { run: () => Promise.resolve(null) },
        ...createFakeStore(),
        logs,
        toasts,
        setTime: (ms) => {
            now = ms;
        },
    };
}
