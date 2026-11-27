/**
 * Step collector: while a model step streams, keeps the step phase in state;
 * when it ends, records the request's usage and API time, and appends one
 * reply entry. Nothing here draws, and the step result passes through as is.
 */
import type {
    EngineInterface,
    TurnStepChunk,
    TurnStepInput,
    TurnStepResult,
} from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { MAX_REPLIES, MAX_REQUESTS, createState } from '../adapter/state';
import type {
    HudState as State,
    ReplyStats,
    RequestSample,
    StepState,
    Usage,
} from '../adapter/state';

export interface StepDeps {
    state: State;
    clock: Clock;
}

type Phase = StepState['phase'];
type StepUsage = NonNullable<TurnStepResult['usage']>;

function createDeps($: EngineInterface): StepDeps {
    return {
        state: createState($),
        clock: createClock($),
    };
}

function phaseOf(chunk: TurnStepChunk): Phase | null {
    switch (chunk.kind) {
        case 'thinking':
            return 'thinking';
        case 'text':
            return 'writing';
        case 'tool':
            return 'tool';
        default:
            return null;
    }
}

function usageOf(raw: StepUsage): Usage {
    const write5m = raw.ephemeral_5m_input_tokens ?? 0;
    const write1h = raw.ephemeral_1h_input_tokens ?? 0;
    const hasSplit = write5m + write1h > 0;
    return {
        input: raw.input_tokens,
        cacheRead: raw.cache_read_input_tokens,
        cacheWrite5m: hasSplit ? write5m : raw.cache_creation_input_tokens,
        cacheWrite1h: write1h,
        output: raw.output_tokens,
    };
}

function addUsage(a: Usage, b: Usage): Usage {
    return {
        input: a.input + b.input,
        cacheRead: a.cacheRead + b.cacheRead,
        cacheWrite5m: a.cacheWrite5m + b.cacheWrite5m,
        cacheWrite1h: a.cacheWrite1h + b.cacheWrite1h,
        output: a.output + b.output,
    };
}

async function beginStep(deps: StepDeps, e: TurnStepInput): Promise<void> {
    if (e.agentId !== undefined) {
        return;
    }
    await deps.state.step.update((current) => ({
        ...current,
        model: e.model,
        effort: e.effort === undefined ? null : String(e.effort),
        isThinking: false,
        phase: 'idle',
    }));
}

async function enterPhase(deps: StepDeps, phase: Phase): Promise<void> {
    await deps.state.step.update((current) => ({
        ...current,
        phase,
        isThinking: current.isThinking || phase === 'thinking',
    }));
}

const NO_USAGE: Usage = {
    input: 0,
    cacheRead: 0,
    cacheWrite5m: 0,
    cacheWrite1h: 0,
    output: 0,
};

async function safely<T>(work: () => Promise<T>, fallback: T): Promise<T> {
    try {
        return await work();
    } catch {
        // NOTE:: a collector that throws must never break the turn.
        return fallback;
    }
}

function sampleOf(
    usage: Usage,
    e: TurnStepInput,
    timing: { at: number; apiMs: number },
): RequestSample {
    return {
        ...usage,
        at: timing.at,
        model: e.model,
        apiMs: timing.apiMs,
        agentId: e.agentId ?? null,
    };
}

async function takePendingRows(deps: StepDeps): Promise<string[]> {
    let taken: string[] = [];
    await deps.state.pendingRows.update((pending) => {
        taken = pending;
        return [];
    });
    return taken;
}

async function endStep(
    deps: StepDeps,
    e: TurnStepInput,
    finished: { startedAt: number; result: TurnStepResult },
): Promise<void> {
    const at = await deps.clock.now();
    const apiMs = at - finished.startedAt;
    const usage =
        finished.result.usage === null ? null : usageOf(finished.result.usage);
    const sample = sampleOf(usage ?? NO_USAGE, e, { at, apiMs });
    const isMain = e.agentId === undefined;
    const step = await deps.state.step.update((current) => ({
        ...current,
        phase: isMain ? 'idle' : current.phase,
        apiMs: current.apiMs + apiMs,
        lastRequestAt: isMain ? at : current.lastRequestAt,
        requestCount: current.requestCount + (usage === null ? 0 : 1),
        totals:
            usage === null ? current.totals : addUsage(current.totals, usage),
        last: isMain ? (usage ?? current.last) : current.last,
        requests:
            usage === null
                ? current.requests
                : [...current.requests, sample].slice(-MAX_REQUESTS),
    }));
    const turn = (await deps.state.turn.get()).number;
    const rows = isMain ? await takePendingRows(deps) : [];
    const owner = e.agentId ?? String(turn);
    const reply: ReplyStats = {
        key: `${owner}:${String(e.index)}`,
        turn,
        model: e.model,
        effort: step.effort,
        isThinking: step.isThinking,
        usage: usage ?? NO_USAGE,
        apiMs,
        agentId: e.agentId ?? null,
        rows,
    };
    await deps.state.replies.update((replies) =>
        [...replies, reply].slice(-MAX_REPLIES),
    );
}

export async function beginModelStep(
    $: EngineInterface,
    e: TurnStepInput,
): Promise<number> {
    const deps = createDeps($);
    const startedAt = await safely(() => deps.clock.now(), 0);
    await safely(() => beginStep(deps, e), undefined);
    return startedAt;
}

export async function recordStepChunk(
    $: EngineInterface,
    e: TurnStepInput,
    chunk: TurnStepChunk,
): Promise<void> {
    if (e.agentId !== undefined) {
        return;
    }
    const deps = createDeps($);
    const phase = phaseOf(chunk);
    if (phase !== null) {
        await safely(() => enterPhase(deps, phase), undefined);
    }
}

export async function finishModelStep(
    $: EngineInterface,
    e: TurnStepInput,
    finished: { startedAt: number; result: TurnStepResult },
): Promise<void> {
    const deps = createDeps($);
    await safely(() => endStep(deps, e, finished), undefined);
}
