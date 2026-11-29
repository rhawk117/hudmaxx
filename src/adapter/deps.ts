/**
 * Shared adapter bundle: one createDeps($) builds every adapter a collector or
 * surface needs. Each adapter is built on first use and then reused, so a
 * render hook that calls createDeps on every draw pays only for what it reads.
 */
import type { EngineInterface } from 'claude-code';

import { createClock } from './clock';
import type { Clock } from './clock';
import { createProcesses } from './process';
import type { Processes } from './process';
import { createSession } from './session';
import type { Session } from './session';
import { createState } from './state';
import type { HudState } from './state';
import { createStore } from './store';
import type { Store } from './store';
import { createUi } from './ui';
import type { Ui } from './ui';
import { createVcs } from './vcs';
import type { Vcs } from './vcs';

export interface Deps {
    readonly state: HudState;
    readonly ui: Ui;
    readonly clock: Clock;
    readonly process: Processes;
    readonly vcs: Vcs;
    readonly store: Store;
    readonly session: Session;
}

function once<T>(build: () => T): () => T {
    let built: T | null = null;
    return () => {
        built ??= build();
        return built;
    };
}

export function createDeps($: EngineInterface): Deps {
    const state = once(() => createState($));
    const ui = once(() => createUi($));
    const clock = once(() => createClock($));
    const process = once(() => createProcesses($));
    const vcs = once(() => createVcs($));
    const store = once(() => createStore($));
    const session = once(() => createSession($));
    return {
        get state() {
            return state();
        },
        get ui() {
            return ui();
        },
        get clock() {
            return clock();
        },
        get process() {
            return process();
        },
        get vcs() {
            return vcs();
        },
        get store() {
            return store();
        },
        get session() {
            return session();
        },
    };
}
