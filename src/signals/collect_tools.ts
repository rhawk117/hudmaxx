/**
 * Tool collector: records every tool call in the feed. A call is appended as
 * running before the engine runs it and settled to ok or failed afterwards,
 * with its duration, result text and error text. The engine result is always
 * returned unchanged. Nothing here draws.
 */
import type { Args, EngineInterface } from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { createState } from '../adapter/state';
import type { HudState as State, ToolCall } from '../adapter/state';
import type { HudConfig } from './config';
import { countFingerprint, detectLoop, fingerprint } from './fingerprint';
import { lineDelta } from './line_delta';
import type { LineDelta } from './line_delta';
import { toolResult, toolTarget } from './tool_target';

export const FEED_LIMIT = 200;

export function appendToFeed(feed: ToolCall[], entry: ToolCall): ToolCall[] {
    return [...feed, entry].slice(-FEED_LIMIT);
}

const TARGET_COLUMNS = 80;
const RESULT_COLUMNS = 80;
const NO_ERROR_TEXT = 'tool call failed';
const ERROR_TAGS = /<\/?tool_use_error>/g;

function stripErrorTags(text: string): string {
    return text.replace(ERROR_TAGS, '').trim();
}

export interface ToolsDeps {
    state: State;
    clock: Clock;
}

interface CallFacts {
    id: string;
    tool: string;
    agentId: string | null;
    input: Record<string, unknown>;
}

interface Outcome {
    status: 'ok' | 'failed';
    result: string;
    error: string | null;
}

function createDeps($: EngineInterface): ToolsDeps {
    return {
        state: createState($),
        clock: createClock($),
    };
}

const ENVELOPE_KEYS = new Set(['tool', 'tool_use_id', 'agentId']);

function readFacts(e: object): CallFacts {
    const record = e as Record<string, unknown>;
    const input = Object.fromEntries(
        Object.entries(record).filter(([key]) => !ENVELOPE_KEYS.has(key)),
    );
    const agentId = record.agentId;
    return {
        id: String(record.tool_use_id),
        tool: String(record.tool),
        agentId: typeof agentId === 'string' ? agentId : null,
        input,
    };
}

function readOutcome(reply: unknown): Outcome {
    const { isError, text, result } = reply as {
        isError?: boolean;
        text?: string;
        result?: unknown;
    };
    if (isError === true) {
        const clean = text === undefined ? undefined : stripErrorTags(text);
        return {
            status: 'failed',
            result: toolResult(clean ?? result, RESULT_COLUMNS),
            error: clean ?? NO_ERROR_TEXT,
        };
    }
    const shown = toolResult(text ?? result, RESULT_COLUMNS);
    return { status: 'ok', result: shown, error: null };
}

function readFailure(error: unknown): Outcome {
    const raw = error instanceof Error ? error.message : String(error);
    return { status: 'failed', result: '', error: stripErrorTags(raw) };
}

async function recordStart(
    deps: ToolsDeps,
    facts: CallFacts,
    config: HudConfig,
): Promise<number> {
    const at = await deps.clock.now();
    const { number, startedAt } = await deps.state.turn.get();
    const print = fingerprint(facts.tool, facts.input);
    const entry: ToolCall = {
        id: facts.id,
        at,
        turn: number,
        sinceTurnMs: startedAt === null ? null : at - startedAt,
        agentId: facts.agentId,
        tool: facts.tool,
        target: toolTarget(facts.tool, facts.input, TARGET_COLUMNS),
        result: '',
        durationMs: null,
        status: 'running',
        error: null,
        fingerprint: print,
    };
    await deps.state.tools.update((current) => {
        const fingerprints = countFingerprint(current.fingerprints, print);
        return {
            feed: appendToFeed(current.feed, entry),
            fingerprints,
            loop: detectLoop(
                fingerprints[print] ?? 0,
                facts.tool,
                config.thresholds.loopRepeatCount,
            ),
        };
    });
    return at;
}

export interface Started {
    id: string;
    at: number;
    delta: LineDelta;
}

export type ToolOutcome =
    { kind: 'reply'; reply: unknown } | { kind: 'failure'; error: unknown };

async function recordEnd(
    deps: ToolsDeps,
    started: Started,
    outcome: Outcome,
): Promise<void> {
    const { id, at: startedAt } = started;
    const endedAt = await deps.clock.now();
    const durationMs = endedAt - startedAt;
    await deps.state.tools.update((current) => ({
        ...current,
        feed: current.feed.map((entry) =>
            entry.id === id ? { ...entry, ...outcome, durationMs } : entry,
        ),
    }));
    if (outcome.status === 'ok') {
        const { added, removed } = started.delta;
        await deps.state.measure.update((current) => ({
            ...current,
            linesAdded: (current.linesAdded ?? 0) + added,
            linesRemoved: (current.linesRemoved ?? 0) + removed,
        }));
    }
}

async function begin(
    deps: ToolsDeps,
    facts: CallFacts,
    config: HudConfig,
): Promise<Started | null> {
    try {
        const at = await recordStart(deps, facts, config);
        return {
            id: facts.id,
            at,
            delta: lineDelta(facts.tool, facts.input),
        };
    } catch {
        // NOTE:: a collector that throws must never change a tool result.
        return null;
    }
}

async function finish(
    deps: ToolsDeps,
    started: Started | null,
    outcome: () => Outcome,
): Promise<void> {
    if (started === null) {
        return;
    }
    try {
        await recordEnd(deps, started, outcome());
    } catch {
        // NOTE:: a collector that throws must never change a tool result.
    }
}

export async function beginToolCall(
    $: EngineInterface,
    e: Args<'tool.call'>,
    config: HudConfig,
): Promise<Started | null> {
    try {
        const deps = createDeps($);
        return await begin(deps, readFacts(e), config);
    } catch {
        // NOTE:: a collector that throws must never change a tool result.
        return null;
    }
}

export async function resetToolLoop($: EngineInterface): Promise<void> {
    try {
        const { state } = createDeps($);
        await state.tools.update((current) => ({
            ...current,
            fingerprints: {},
            loop: null,
        }));
    } catch {
        // NOTE:: a collector that throws must never break a turn.
    }
}

export async function finishToolCall(
    $: EngineInterface,
    open: Started | null,
    outcome: ToolOutcome,
): Promise<void> {
    try {
        const deps = createDeps($);
        await finish(deps, open, () => {
            if (outcome.kind === 'failure') {
                return readFailure(outcome.error);
            }
            return readOutcome(outcome.reply);
        });
    } catch {
        // NOTE:: a collector that throws must never change a tool result.
    }
}
