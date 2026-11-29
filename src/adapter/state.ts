/**
 * State contract for hudmaxx: shape types, list bounds, one atom per key with
 * its default, and createState, the single adapter every collector and
 * renderer uses to read and update them. Only event hooks write.
 */
import { atom, read, update } from 'claude-code';
import type { PluginState, StateDollar, Usage } from 'claude-code';

export type {
    AgentCall,
    AgentFacts,
    GitState,
    AutoCompact,
    FrameState,
    MeasureState,
    PaneState,
    PendingPermission,
    PersistState,
    PermissionState,
    QuestionsState,
    RateLimit,
    ReplyStats,
    RequestSample,
    SessionState,
    StepState,
    StoredAnswer,
    TickState,
    ToastsState,
    ToolCall,
    ToolsState,
    TurnState,
    Usage,
} from 'claude-code';

export const MAX_REQUESTS = 50;
export const MAX_REPLIES = 30;
export const MAX_SAMPLES = 60;
export const MAX_FEED = 200;
export const MAX_AGENTS = 30;
export const MAX_AGENT_CALLS = 8;
export const MAX_ANSWERS = 20;
export const MAX_DIAGRAMS = 20;

export type HudmaxxState = PluginState['hudmaxx'];

export type StateKey = keyof HudmaxxState;

const EMPTY_USAGE: Usage = {
    input: 0,
    cacheRead: 0,
    cacheWrite5m: 0,
    cacheWrite1h: 0,
    output: 0,
};

export const defaults: HudmaxxState = {
    session: {
        version: null,
        model: null,
        sessionName: null,
        startedAt: null,
        isFastMode: null,
    },
    turn: {
        number: 0,
        turnId: null,
        startedAt: null,
        isRunning: false,
        lastWallMs: null,
        totalWallMs: 0,
    },
    step: {
        model: null,
        effort: null,
        isThinking: false,
        phase: 'idle',
        requestCount: 0,
        apiMs: 0,
        totals: EMPTY_USAGE,
        last: null,
        lastRequestAt: null,
        requests: [],
    },
    replies: [],
    pendingRows: [],
    measure: {
        contextTokens: null,
        contextWindow: null,
        contextPercent: null,
        limits: [],
        costUsd: null,
        baselineCostUsd: null,
        autoCompact: null,
        linesAdded: null,
        linesRemoved: null,
        samples: { context: [], cost: [], fiveHour: [], sevenDay: [] },
    },
    git: {
        branch: null,
        ahead: null,
        isDirty: null,
        changed: null,
        untracked: null,
        prState: null,
        prNumber: null,
        prCheckedAt: null,
    },
    tools: { feed: [], fingerprints: {}, loop: null },
    agents: [],
    pane: { tab: 'tools', isOpen: false, isPlaced: null },
    permission: { pending: null, approvals: 0 },
    questions: { count: 0, recent: [] },
    mermaid: {},
    toasts: {
        lastMissAt: null,
        coldWarnedFor: null,
        loopWarnedTurn: null,
        isPaceWarned: false,
    },
    persist: { sessionId: null },
    tick: { at: 0 },
    frame: { n: 0 },
};

const session = atom({ plugin: 'hudmaxx', key: 'session' }, defaults.session);
const turn = atom({ plugin: 'hudmaxx', key: 'turn' }, defaults.turn);
const step = atom({ plugin: 'hudmaxx', key: 'step' }, defaults.step);
const replies = atom({ plugin: 'hudmaxx', key: 'replies' }, defaults.replies);
const pendingRows = atom(
    { plugin: 'hudmaxx', key: 'pendingRows' },
    defaults.pendingRows,
);
const measure = atom({ plugin: 'hudmaxx', key: 'measure' }, defaults.measure);
const git = atom({ plugin: 'hudmaxx', key: 'git' }, defaults.git);
const tools = atom({ plugin: 'hudmaxx', key: 'tools' }, defaults.tools);
const agents = atom({ plugin: 'hudmaxx', key: 'agents' }, defaults.agents);
const pane = atom({ plugin: 'hudmaxx', key: 'pane' }, defaults.pane);
const permission = atom(
    { plugin: 'hudmaxx', key: 'permission' },
    defaults.permission,
);
const questions = atom(
    { plugin: 'hudmaxx', key: 'questions' },
    defaults.questions,
);
const mermaid = atom({ plugin: 'hudmaxx', key: 'mermaid' }, defaults.mermaid);
const toasts = atom({ plugin: 'hudmaxx', key: 'toasts' }, defaults.toasts);
const persist = atom({ plugin: 'hudmaxx', key: 'persist' }, defaults.persist);
const tick = atom({ plugin: 'hudmaxx', key: 'tick' }, defaults.tick);
const frame = atom({ plugin: 'hudmaxx', key: 'frame' }, defaults.frame);

export interface Slot<T> {
    get(): Promise<T>;
    update(change: (value: T) => T): Promise<T>;
}

export type HudState = { [K in StateKey]: Slot<HudmaxxState[K]> };

// NOTE:: the scan needs a literal atom const in each read and update, so the per-key get/update block stays
export function createState($: StateDollar): HudState {
    return {
        session: {
            get: () => read($, session),
            update: (change) => update($, session, change),
        },
        turn: {
            get: () => read($, turn),
            update: (change) => update($, turn, change),
        },
        step: {
            get: () => read($, step),
            update: (change) => update($, step, change),
        },
        replies: {
            get: () => read($, replies),
            update: (change) => update($, replies, change),
        },
        pendingRows: {
            get: () => read($, pendingRows),
            update: (change) => update($, pendingRows, change),
        },
        measure: {
            get: () => read($, measure),
            update: (change) => update($, measure, change),
        },
        git: {
            get: () => read($, git),
            update: (change) => update($, git, change),
        },
        tools: {
            get: () => read($, tools),
            update: (change) => update($, tools, change),
        },
        agents: {
            get: () => read($, agents),
            update: (change) => update($, agents, change),
        },
        pane: {
            get: () => read($, pane),
            update: (change) => update($, pane, change),
        },
        permission: {
            get: () => read($, permission),
            update: (change) => update($, permission, change),
        },
        questions: {
            get: () => read($, questions),
            update: (change) => update($, questions, change),
        },
        mermaid: {
            get: () => read($, mermaid),
            update: (change) => update($, mermaid, change),
        },
        toasts: {
            get: () => read($, toasts),
            update: (change) => update($, toasts, change),
        },
        persist: {
            get: () => read($, persist),
            update: (change) => update($, persist, change),
        },
        tick: {
            get: () => read($, tick),
            update: (change) => update($, tick, change),
        },
        frame: {
            get: () => read($, frame),
            update: (change) => update($, frame, change),
        },
    };
}
