/**
 * Session collector: when a session starts, records the engine version, model
 * id, session name and start time in state. Nothing here draws. The hub guards
 * every call, so a failure here never reaches the engine event.
 */
import type { Args, EngineInterface } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';

type SessionDeps = Pick<Deps, 'state' | 'session' | 'clock'>;

export async function recordSessionStartWith(
    deps: SessionDeps,
    e: Args<'classic.SessionStart'>,
): Promise<void> {
    const { version } = await deps.session.version();
    const model = await deps.session.model();
    const startedAt = await deps.clock.now();
    await deps.state.session.update((current) => ({
        ...current,
        version,
        model,
        sessionName: e.session_title ?? null,
        startedAt,
    }));
}

export async function recordSessionStart(
    $: EngineInterface,
    e: Args<'classic.SessionStart'>,
): Promise<void> {
    await recordSessionStartWith(createDeps($), e);
}
