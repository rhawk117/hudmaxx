/**
 * Toasts: announces events once per occurrence from event hooks. A cache miss
 * names its cause and the tokens rewritten; the toasts atom remembers the
 * newest miss already announced. Nothing here draws.
 */
import type { EngineInterface } from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { createState } from '../adapter/state';
import type { HudState as State } from '../adapter/state';
import { createUi } from '../adapter/ui';
import type { Ui } from '../adapter/ui';
import { formatTokens } from '../render/format';
import { summarizeCache } from '../signals/cache';
import type { CacheMiss } from '../signals/cache';

export interface ToastDeps {
    state: State;
    ui: Ui;
    clock: Clock;
}

function createDeps($: EngineInterface): ToastDeps {
    return {
        state: createState($),
        ui: createUi($),
        clock: createClock($),
    };
}

export function missToast(miss: CacheMiss): string {
    return `cache miss (${miss.cause}): ${formatTokens(miss.tokensRewritten)} rewritten`;
}

async function announceMiss(deps: ToastDeps): Promise<void> {
    const { requests } = await deps.state.step.get();
    const now = await deps.clock.now();
    const miss = summarizeCache(requests, now).misses.at(-1);
    if (miss === undefined) {
        return;
    }
    const { lastMissAt } = await deps.state.toasts.get();
    if (lastMissAt !== null && miss.at <= lastMissAt) {
        return;
    }
    await deps.state.toasts.update((current) => ({
        ...current,
        lastMissAt: miss.at,
    }));
    deps.ui.toast(missToast(miss));
}

export async function announceCacheMiss($: EngineInterface): Promise<void> {
    try {
        await announceMiss(createDeps($));
    } catch {
        // NOTE:: a toast that fails must never break the step.
    }
}
