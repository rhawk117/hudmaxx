/**
 * Turn collector: counts turns and times them. A turn start raises the turn
 * number and stamps its start; a turn complete records the wall time. Nothing
 * here draws. The hub guards every call, so a failure here never reaches the
 * engine event.
 */
import type { Args, EngineInterface } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';

type TurnDeps = Pick<Deps, 'state' | 'clock'>;

export async function recordTurnStartWith(
    deps: TurnDeps,
    e: Args<'turn.start'>,
): Promise<void> {
    if (e.agentId !== undefined) {
        return;
    }
    const startedAt = await deps.clock.now();
    await deps.state.turn.update((current) => ({
        ...current,
        number: current.number + 1,
        turnId: e.turnId,
        startedAt,
        isRunning: true,
    }));
}

export async function recordTurnStart(
    $: EngineInterface,
    e: Args<'turn.start'>,
): Promise<void> {
    await recordTurnStartWith(createDeps($), e);
}

export async function recordTurnCompleteWith(
    deps: TurnDeps,
    e: Args<'turn.complete'>,
): Promise<void> {
    if (e.agentId !== undefined) {
        return;
    }
    const endedAt = await deps.clock.now();
    await deps.state.turn.update((current) => {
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
}

export async function recordTurnComplete(
    $: EngineInterface,
    e: Args<'turn.complete'>,
): Promise<void> {
    await recordTurnCompleteWith(createDeps($), e);
}
