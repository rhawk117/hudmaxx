/**
 * Question collector: after the AskUserQuestion tool is answered, each
 * question with its option labels and the chosen answer is stored under a key
 * of its own, counted, and kept in the recent list. A session start loads the
 * newest stored answers back. The tool result is never changed. Nothing here
 * draws.
 */
import type { Args, EngineInterface } from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { createState } from '../adapter/state';
import type { HudState as State, StoredAnswer } from '../adapter/state';
import { createStore } from '../adapter/store';
import type { Store } from '../adapter/store';
import { fingerprint } from './fingerprint';

export const RECENT_LIMIT = 20;

const ANSWER_PREFIX = 'answer/';
const ASK_TOOL = 'AskUserQuestion';

export interface QuestionsDeps {
    state: State;
    store: Store;
    clock: Clock;
}

interface AskedQuestion {
    question: string;
    options: string[];
}

function createDeps($: EngineInterface): QuestionsDeps {
    return {
        state: createState($),
        store: createStore($),
        clock: createClock($),
    };
}

export function answerKey(at: number, question: string): string {
    return `${ANSWER_PREFIX}${String(at)}-${fingerprint('question', question)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function readOptions(raw: unknown): string[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const labels: string[] = [];
    for (const option of raw) {
        if (isRecord(option) && typeof option.label === 'string') {
            labels.push(option.label);
        }
    }
    return labels;
}

function readQuestions(e: object): AskedQuestion[] {
    const { questions } = e as { questions?: unknown };
    if (!Array.isArray(questions)) {
        return [];
    }
    const asked: AskedQuestion[] = [];
    for (const item of questions) {
        if (isRecord(item) && typeof item.question === 'string') {
            asked.push({
                question: item.question,
                options: readOptions(item.options),
            });
        }
    }
    return asked;
}

function readAnswers(reply: unknown): Record<string, unknown> | null {
    if (!isRecord(reply) || !isRecord(reply.result)) {
        return null;
    }
    const { answers } = reply.result;
    if (!isRecord(answers)) {
        return null;
    }
    return answers;
}

function newestOf(answers: readonly StoredAnswer[]): StoredAnswer[] {
    return answers.slice(-RECENT_LIMIT);
}

async function storeAnswer(
    deps: QuestionsDeps,
    asked: AskedQuestion,
    answer: string,
): Promise<void> {
    const at = await deps.clock.now();
    const key = answerKey(at, asked.question);
    const stored: StoredAnswer = {
        key,
        at,
        question: asked.question,
        options: asked.options,
        answer,
    };
    await deps.store.put(key, stored);
    await deps.state.questions.update((current) => ({
        count: current.count + 1,
        recent: newestOf([...current.recent, stored]),
    }));
}

export async function recordAnswers(
    $: EngineInterface,
    e: Args<'tool.call'>,
    reply: unknown,
): Promise<void> {
    try {
        if (e.tool !== ASK_TOOL) {
            return;
        }
        const answers = readAnswers(reply);
        if (answers === null) {
            return;
        }
        const deps = createDeps($);
        for (const asked of readQuestions(e)) {
            const answer = answers[asked.question];
            if (typeof answer === 'string') {
                await storeAnswer(deps, asked, answer);
            }
        }
    } catch {
        // NOTE:: a collector that throws must never break a tool call.
    }
}

function isStoredAnswer(value: unknown): value is StoredAnswer {
    if (!isRecord(value)) {
        return false;
    }
    const hasText =
        typeof value.key === 'string' && typeof value.question === 'string';
    const hasFacts =
        typeof value.at === 'number' && typeof value.answer === 'string';
    return hasText && hasFacts && Array.isArray(value.options);
}

export async function loadAnswers($: EngineInterface): Promise<void> {
    try {
        const deps = createDeps($);
        const keys = await deps.store.list(ANSWER_PREFIX);
        const loaded: StoredAnswer[] = [];
        for (const key of keys) {
            const value = await deps.store.get<unknown>(key);
            if (isStoredAnswer(value)) {
                loaded.push(value);
            }
        }
        loaded.sort((left, right) => left.at - right.at);
        await deps.state.questions.update((current) => ({
            ...current,
            recent: newestOf(loaded),
        }));
    } catch {
        // NOTE:: a collector that throws must never break the session.
    }
}
