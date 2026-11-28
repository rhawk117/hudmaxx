/**
 * Question collector: an answered AskUserQuestion call leaves one store key
 * per question and an entry in the recent list, and the tool result reaches
 * the caller unchanged. A session start loads the newest stored answers back.
 * The kit answers $.state only inside hooks, so writes are captured through a
 * stub of the state write.
 */
import type { On } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import { MAX_ANSWERS } from '../src/adapter/state';
import type { QuestionsState, StoredAnswer } from '../src/adapter/state';
import {
    MAX_STORED_ANSWERS,
    answerKey,
} from '../src/signals/collect_questions';

const NOW = 1_700_000_000_000;
const QUESTION = 'Which library should we use?';

interface StateEvent {
    key: string;
    value: unknown;
}

const REPLY = {
    result: { answers: { [QUESTION]: 'Zod' } },
    text: 'User has answered',
};

function stubQuestions(
    on: On,
    seed: Record<string, unknown> = {},
): {
    written: () => QuestionsState | null;
    held: Map<string, unknown>;
    reads: { count: number };
} {
    const reads = { count: 0 };
    const held = new Map<string, unknown>();
    let last: QuestionsState | null = null;
    for (const [key, value] of Object.entries(seed)) {
        held.set(key, value);
    }
    on('store.set', (_api, e) => {
        const write = e as unknown as StateEvent;
        held.set(write.key, write.value);
        return { value: undefined };
    });
    on('store.delete', (_api, e) => {
        held.delete((e as unknown as StateEvent).key);
        return { value: undefined };
    });
    on('store.keys', () => ({ value: [...held.keys()] }));
    on('store.get', (_api, e) => {
        reads.count += 1;
        return { value: held.get((e as unknown as StateEvent).key) };
    });
    on('clock.now', () => ({ value: NOW }));
    on('classic.SessionStart', () => ({}));
    on('state.get', () => ({ value: { value: undefined, version: 1 } }));
    on('state.set', (_api, e) => {
        const write = e as unknown as StateEvent;
        if (write.key === 'questions') {
            last = write.value as QuestionsState;
        }
        return { value: { isSet: true, version: 1 } };
    });
    on('tool.call', () => REPLY);
    return { written: () => last, held, reads };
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

describe('answerKey', () => {
    test('is stable and differs per question and time', () => {
        expect(answerKey(NOW, QUESTION)).toBe(answerKey(NOW, QUESTION));
        expect(answerKey(NOW, QUESTION)).toMatch(/^answer\/1700000000000-/);
        expect(answerKey(NOW, 'other?')).not.toBe(answerKey(NOW, QUESTION));
    });
});

describe('collectQuestions', () => {
    test('stores each answer under its own key and passes the result on', async ($, on) => {
        const seen = stubQuestions(on);
        const reply = await $.tool.call({
            tool: 'AskUserQuestion',
            questions: [
                {
                    question: QUESTION,
                    header: 'Library',
                    options: [
                        { label: 'Zod', description: 'schemas' },
                        { label: 'Yup', description: 'older' },
                    ],
                    multiSelect: false,
                },
            ],
        });
        expect(reply).toEqual(REPLY);
        const key = answerKey(NOW, QUESTION);
        expect(seen.held.get(key)).toEqual({
            key,
            at: NOW,
            question: QUESTION,
            options: ['Zod', 'Yup'],
            answer: 'Zod',
        });
        expect(seen.written()?.count).toBe(1);
        expect(seen.written()?.recent[0]?.answer).toBe('Zod');
    });

    test('skips a question with no readable answer', async ($, on) => {
        const seen = stubQuestions(on);
        await $.tool.call({
            tool: 'AskUserQuestion',
            questions: [
                {
                    question: 'Another one?',
                    header: 'Other',
                    options: [],
                    multiSelect: false,
                },
            ],
        });
        expect(seen.written()).toBeNull();
    });

    test('a session start loads the newest answers into recent', async ($, on) => {
        const total = MAX_ANSWERS + 5;
        const seed: Record<string, unknown> = {};
        for (let at = 1; at <= total; at += 1) {
            seed[answerKey(at, `question ${String(at)}`)] = stored(at);
        }
        const seen = stubQuestions(on, seed);
        await $.classic.SessionStart({ source: 'startup' });
        const recent = seen.written()?.recent ?? [];
        expect(recent).toHaveLength(MAX_ANSWERS);
        expect(recent.at(-1)?.at).toBe(total);
        expect(recent[0]?.at).toBe(total - MAX_ANSWERS + 1);
    });

    test('keeps at most the retention limit after 300 answers and reads only the newest', async ($, on) => {
        const seed: Record<string, unknown> = {};
        for (let at = 1; at <= 300; at += 1) {
            seed[answerKey(at, `question ${String(at)}`)] = stored(at);
        }
        const seen = stubQuestions(on, seed);
        await $.tool.call({
            tool: 'AskUserQuestion',
            questions: [
                {
                    question: QUESTION,
                    header: 'Library',
                    options: [],
                    multiSelect: false,
                },
            ],
        });
        expect(seen.held.size).toBe(MAX_STORED_ANSWERS);
        expect(seen.held.has(answerKey(NOW, QUESTION))).toBe(true);
        expect(seen.held.has(answerKey(1, 'question 1'))).toBe(false);
        seen.reads.count = 0;
        await $.classic.SessionStart({ source: 'startup' });
        expect(seen.reads.count).toBeLessThanOrEqual(MAX_STORED_ANSWERS);
        expect(seen.written()?.recent).toHaveLength(MAX_ANSWERS);
    });
});
