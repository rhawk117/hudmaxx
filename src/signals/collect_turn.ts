/**
 * Turn collector: counts turns and times them. A turn start raises the turn
 * number and stamps its start; a turn complete records the wall time. Nothing
 * here draws.
 */
import type { EngineInterface, On } from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { createState } from '../adapter/state';
import type { HudState as State } from '../adapter/state';

export interface TurnDeps {
    state: State;
    clock: Clock;
}

function createDeps($: EngineInterface): TurnDeps {
    return {
        state: createState($),
        clock: createClock($),
    };
}

export function registerCollectTurn(on: On): void {
    on('turn.start', async ($, e, next) => {
        try {
            const { state, clock } = createDeps($);
            const startedAt = await clock.now();
            await state.turn.update((current) => ({
                ...current,
                number: current.number + 1,
                turnId: e.turnId,
                startedAt,
                isRunning: true,
            }));
        } catch {
            // NOTE:: a collector that throws must never break a turn.
        }
        return next(e);
    });

    on('turn.complete', async ($, e, next) => {
        try {
            const { state, clock } = createDeps($);
            const endedAt = await clock.now();
            await state.turn.update((current) => {
                const wallMs =
                    current.startedAt === null
                        ? e.durationMs
                        : endedAt - current.startedAt;
                return {
                    ...current,
                    isRunning: false,
                    lastWallMs: wallMs,
                    totalWallMs: current.totalWallMs + wallMs,
                };
            });
        } catch {
            // NOTE:: a collector that throws must never break a turn.
        }
        return next(e);
    });
}
