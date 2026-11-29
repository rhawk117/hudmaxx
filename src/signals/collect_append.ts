/**
 * Append collector: notes the id of each stored main-loop assistant reply row.
 * While a model step runs the id waits in the pending list for the step's
 * reply entry; when no step runs it joins the newest main-loop reply entry.
 * Nothing here draws, and the row passes through as is.
 */
import type { EngineInterface, SessionAppendInput } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';
import type { HudState as State } from '../adapter/state';

export type AppendDeps = Pick<Deps, 'state'>;

export const MAX_PENDING_ROWS = 20;

function isMainReply(e: SessionAppendInput): boolean {
    return (
        e.door === 'response' &&
        e.message.type === 'assistant' &&
        e.agentId === undefined
    );
}

async function addPending(state: State, uuid: string): Promise<void> {
    await state.pendingRows.update((pending) =>
        [...pending, uuid].slice(-MAX_PENDING_ROWS),
    );
}

async function addToNewestReply(state: State, uuid: string): Promise<void> {
    await state.replies.update((replies) => {
        const at = replies.findLastIndex((reply) => reply.agentId === null);
        if (at === -1) {
            return replies;
        }
        return replies.map((reply, index) => {
            if (index !== at) {
                return reply;
            }
            return { ...reply, rows: [...reply.rows, uuid] };
        });
    });
}

export async function recordAppendWith(
    deps: AppendDeps,
    e: SessionAppendInput,
): Promise<void> {
    if (!isMainReply(e)) {
        return;
    }
    const { state } = deps;
    const step = await state.step.get();
    if (step.phase === 'idle') {
        await addToNewestReply(state, e.uuid);
        return;
    }
    await addPending(state, e.uuid);
}

export async function recordAppend(
    $: EngineInterface,
    e: SessionAppendInput,
): Promise<void> {
    await recordAppendWith(createDeps($), e);
}
