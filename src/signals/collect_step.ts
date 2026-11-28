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

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';
import { MAX_REPLIES, MAX_REQUESTS } from '../adapter/state';
import type {
    ReplyStats,
    RequestSample,
    StepState,
    Usage,
} from '../adapter/state';

export type StepDeps = Pick<Deps, 'state' | 'clock'>;

type Phase = StepState['phase'];
type StepUsage = NonNullable<TurnStepResult['usage']>;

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

export async function readStepStartWith(deps: StepDeps): Promise<number> {
    return await deps.clock.now();
}

export async function readStepStart($: EngineInterface): Promise<number> {
    return await readStepStartWith(createDeps($));
}

export async function beginModelStepWith(
    deps: StepDeps,
    e: TurnStepInput,
): Promise<void> {
    await beginStep(deps, e);
}

export async function beginModelStep(
    $: EngineInterface,
    e: TurnStepInput,
): Promise<void> {
    await beginModelStepWith(createDeps($), e);
}

export async function recordStepChunkWith(
    deps: StepDeps,
    e: TurnStepInput,
    chunk: TurnStepChunk,
): Promise<void> {
    if (e.agentId !== undefined) {
        return;
    }
    const phase = phaseOf(chunk);
    if (phase !== null) {
        await enterPhase(deps, phase);
    }
}

export async function recordStepChunk(
    $: EngineInterface,
    e: TurnStepInput,
    chunk: TurnStepChunk,
): Promise<void> {
    await recordStepChunkWith(createDeps($), e, chunk);
}

export async function finishModelStepWith(
    deps: StepDeps,
    e: TurnStepInput,
    finished: { startedAt: number; result: TurnStepResult },
): Promise<void> {
    await endStep(deps, e, finished);
}

export async function finishModelStep(
    $: EngineInterface,
    e: TurnStepInput,
    finished: { startedAt: number; result: TurnStepResult },
): Promise<void> {
    await finishModelStepWith(createDeps($), e, finished);
}
