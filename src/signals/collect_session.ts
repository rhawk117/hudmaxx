/**
 * Session collector: when a session starts, records the engine version, model
 * id, session name and start time in state. Nothing here draws.
 */
import type { EngineInterface, On } from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { createSession } from '../adapter/session';
import type { Session } from '../adapter/session';
import { createState } from '../adapter/state';
import type { HudState as State } from '../adapter/state';

export interface SessionDeps {
    state: State;
    session: Session;
    clock: Clock;
}

function createDeps($: EngineInterface): SessionDeps {
    return {
        state: createState($),
        session: createSession($),
        clock: createClock($),
    };
}

export function registerCollectSession(on: On): void {
    on('classic.SessionStart', async ($, e, next) => {
        try {
            const { state, session, clock } = createDeps($);
            const { version } = await session.version();
            const model = await session.model();
            const startedAt = await clock.now();
            await state.session.update((current) => ({
                ...current,
                version,
                model,
                sessionName: e.session_title ?? null,
                startedAt,
            }));
        } catch {
            // NOTE:: a collector that throws must never break the session.
        }
        return next(e);
    });
}
