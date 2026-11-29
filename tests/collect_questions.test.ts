/**
 * Question collector: an answered AskUserQuestion call leaves one store key
 * per question and an entry in the recent list, and a session start loads the
 * newest stored answers back. The cores run against in-memory deps; one hook
 * test checks the tool result reaches the caller unchanged.
 */
import type { Args } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import { MAX_ANSWERS } from '../src/adapter/state';
import type { StoredAnswer } from '../src/adapter/state';
import {
    MAX_STORED_ANSWERS,
    answerKey,
    loadAnswersWith,
    recordAnswersWith,
} from '../src/signals/collect_questions';
import { createFakeDeps } from './support/fake_deps';
import type { FakeDeps } from './support/fake_deps';

const NOW = 1_700_000_000_000;
const QUESTION = 'Which library should we use?';

const REPLY = {
    result: { answers: { [QUESTION]: 'Zod' } },
    text: 'User has answered',
};

function askCall(question: string, labels: string[]): Args<'tool.call'> {
    return {
        tool: 'AskUserQuestion',
        questions: [
            {
                question,
                header: 'Library',
                options: labels.map((label) => ({ label, description: label })),
                multiSelect: false,
            },
        ],
    } as unknown as Args<'tool.call'>;
}

function stored(at: number): StoredAnswer {
    return {
        key: answerKey(at, `question ${String(at)}`),
        at,
        question: `question ${String(at)}`,
        options: ['a', 'b'],
        answer: 'a',
    };
}

function seeded(total: number): FakeDeps {
    const deps = createFakeDeps({ now: NOW });
    for (let at = 1; at <= total; at += 1) {
        deps.stored.set(answerKey(at, `question ${String(at)}`), stored(at));
    }
    return deps;
}

describe('answerKey', () => {
    test('is stable and differs per question and time', () => {
        expect(answerKey(NOW, QUESTION)).toBe(answerKey(NOW, QUESTION));
        expect(answerKey(NOW, QUESTION)).toMatch(/^answer\/1700000000000-/);
        expect(answerKey(NOW, 'other?')).not.toBe(answerKey(NOW, QUESTION));
    });
});

describe('collectQuestions', () => {
    test('stores each answer under its own key', async () => {
        const deps = createFakeDeps({ now: NOW });
        await recordAnswersWith(deps, askCall(QUESTION, ['Zod', 'Yup']), REPLY);
        const key = answerKey(NOW, QUESTION);
        expect(deps.stored.get(key)).toEqual({
            key,
            at: NOW,
            question: QUESTION,
            options: ['Zod', 'Yup'],
            answer: 'Zod',
        });
        const questions = await deps.state.questions.get();
        expect(questions.count).toBe(1);
        expect(questions.recent[0]?.answer).toBe('Zod');
    });

    test('skips a question with no readable answer', async () => {
        const deps = createFakeDeps({ now: NOW });
        await recordAnswersWith(deps, askCall('Another one?', []), REPLY);
        expect((await deps.state.questions.get()).count).toBe(0);
        expect(deps.stored.size).toBe(0);
    });

    test('a session start loads the newest answers into recent', async () => {
        const total = MAX_ANSWERS + 5;
        const deps = seeded(total);
        await loadAnswersWith(deps);
        const { recent } = await deps.state.questions.get();
        expect(recent).toHaveLength(MAX_ANSWERS);
        expect(recent.at(-1)?.at).toBe(total);
        expect(recent[0]?.at).toBe(total - MAX_ANSWERS + 1);
    });

    test('keeps at most the retention limit after 300 answers and reads only the newest', async () => {
        const deps = seeded(300);
        await recordAnswersWith(deps, askCall(QUESTION, []), REPLY);
        expect(deps.stored.size).toBe(MAX_STORED_ANSWERS);
        expect(deps.stored.has(answerKey(NOW, QUESTION))).toBe(true);
        expect(deps.stored.has(answerKey(1, 'question 1'))).toBe(false);
        deps.storeReads.count = 0;
        await loadAnswersWith(deps);
        expect(deps.storeReads.count).toBeLessThanOrEqual(MAX_STORED_ANSWERS);
        expect((await deps.state.questions.get()).recent).toHaveLength(
            MAX_ANSWERS,
        );
    });
});

describe('the question hook', () => {
    test('passes the tool result on', async ($, on) => {
        on('tool.call', () => REPLY);
        const reply = await $.tool.call(askCall(QUESTION, ['Zod']) as never);
        expect(reply).toEqual(REPLY);
    });
});
