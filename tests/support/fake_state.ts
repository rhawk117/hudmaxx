/**
 * In-memory HudState for tests: every slot starts from a private copy of the
 * adapter defaults and a get returns what the last update left. No engine and
 * no state stub is involved.
 */
import { defaults } from '../../src/adapter/state';
import type {
    HudState,
    HudmaxxState,
    Slot,
    StateKey,
} from '../../src/adapter/state';

function createSlot<K extends StateKey>(
    initial: HudmaxxState[K],
): Slot<HudmaxxState[K]> {
    let held = initial;
    return {
        get: () => Promise.resolve(held),
        update: (change) => {
            held = change(held);
            return Promise.resolve(held);
        },
    };
}

export function createFakeState(): HudState {
    const fresh = structuredClone(defaults);
    return {
        session: createSlot<'session'>(fresh.session),
        turn: createSlot<'turn'>(fresh.turn),
        step: createSlot<'step'>(fresh.step),
        replies: createSlot<'replies'>(fresh.replies),
        pendingRows: createSlot<'pendingRows'>(fresh.pendingRows),
        measure: createSlot<'measure'>(fresh.measure),
        git: createSlot<'git'>(fresh.git),
        tools: createSlot<'tools'>(fresh.tools),
        agents: createSlot<'agents'>(fresh.agents),
        pane: createSlot<'pane'>(fresh.pane),
        permission: createSlot<'permission'>(fresh.permission),
        questions: createSlot<'questions'>(fresh.questions),
        mermaid: createSlot<'mermaid'>(fresh.mermaid),
        toasts: createSlot<'toasts'>(fresh.toasts),
        persist: createSlot<'persist'>(fresh.persist),
        tick: createSlot<'tick'>(fresh.tick),
        frame: createSlot<'frame'>(fresh.frame),
    };
}
