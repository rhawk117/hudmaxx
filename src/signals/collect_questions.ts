/**
 * Question collector: after the AskUserQuestion tool is answered, each
 * question with its option labels and the chosen answer is stored under a key
 * of its own, counted, and kept in the recent list. A session start loads the
 * newest stored answers back. The tool result is never changed. Nothing here
 * draws.
 */
import type { Args, EngineInterface } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';
import { MAX_ANSWERS } from '../adapter/state';
import type { StoredAnswer } from '../adapter/state';
import { fingerprint } from './fingerprint';
import { TOOL } from './tool_names';

const ANSWER_PREFIX = 'answer/';
export const MAX_STORED_ANSWERS = 200;

export type QuestionsDeps = Pick<Deps, 'state' | 'store' | 'clock'>;

interface AskedQuestion {
    question: string;
    options: string[];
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

function keyTime(key: string): number {
    const stamp = key.slice(ANSWER_PREFIX.length).split('-')[0] ?? '';
    const at = Number(stamp);
    return Number.isNaN(at) ? 0 : at;
}

function oldestFirst(keys: readonly string[]): string[] {
    return [...keys].sort((left, right) => keyTime(left) - keyTime(right));
}

async function pruneAnswers(deps: QuestionsDeps): Promise<void> {
    const keys = oldestFirst(await deps.store.list(ANSWER_PREFIX));
    const surplus = keys.length - MAX_STORED_ANSWERS;
    for (const key of keys.slice(0, Math.max(surplus, 0))) {
        await deps.store.remove(key);
    }
}

function newestOf(answers: readonly StoredAnswer[]): StoredAnswer[] {
    return answers.slice(-MAX_ANSWERS);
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
    await pruneAnswers(deps);
    await deps.state.questions.update((current) => ({
        count: current.count + 1,
        recent: newestOf([...current.recent, stored]),
    }));
}

export async function recordAnswersWith(
    deps: QuestionsDeps,
    e: Args<'tool.call'>,
    reply: unknown,
): Promise<void> {
    if (e.tool !== TOOL.ask) {
        return;
    }
    const answers = readAnswers(reply);
    if (answers === null) {
        return;
    }
    for (const asked of readQuestions(e)) {
        const answer = answers[asked.question];
        if (typeof answer === 'string') {
            await storeAnswer(deps, asked, answer);
        }
    }
}

export async function recordAnswers(
    $: EngineInterface,
    e: Args<'tool.call'>,
    reply: unknown,
): Promise<void> {
    await recordAnswersWith(createDeps($), e, reply);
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

export async function loadAnswersWith(deps: QuestionsDeps): Promise<void> {
    const keys = oldestFirst(await deps.store.list(ANSWER_PREFIX)).slice(
        -MAX_ANSWERS,
    );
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
}

export async function loadAnswers($: EngineInterface): Promise<void> {
    await loadAnswersWith(createDeps($));
}
