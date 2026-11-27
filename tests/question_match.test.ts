/**
 * Closest past question lookup.
 */
import { describe, expect, test } from 'claude-code/testing';

import type { StoredAnswer } from '../src/adapter/state';
import {
    closestAnswer,
    MATCH_THRESHOLD,
    similarity,
} from '../src/signals/question_match';

function stored(key: string, at: number, question: string): StoredAnswer {
    return { key, at, question, options: [], answer: `answer ${key}` };
}

const CACHE_QUESTION = 'Which database should we use for the cache?';

describe('similarity', () => {
    test('an exact repeat scores one', () => {
        expect(similarity(CACHE_QUESTION, CACHE_QUESTION)).toBe(1);
    });

    test('two empty questions score zero', () => {
        expect(similarity('', '?!')).toBe(0);
    });
});

describe('closestAnswer', () => {
    const past = [
        stored('a', 1, CACHE_QUESTION),
        stored('b', 2, 'What colour is the sidebar'),
    ];

    test('an exact repeat returns its answer', () => {
        expect(closestAnswer(CACHE_QUESTION, past)?.key).toBe('a');
    });

    test('a reworded question still matches', () => {
        const reworded = 'which database do we use for cache';
        expect(similarity(reworded, CACHE_QUESTION)).toBeGreaterThan(
            MATCH_THRESHOLD,
        );
        expect(closestAnswer(reworded, past)?.key).toBe('a');
    });

    test('an unrelated question gives null', () => {
        expect(closestAnswer('Deploy to staging now', past)).toBeNull();
    });

    test('an empty list gives null', () => {
        expect(closestAnswer(CACHE_QUESTION, [])).toBeNull();
    });

    test('the newest wins a tie', () => {
        const tied = [
            stored('old', 1, CACHE_QUESTION),
            stored('new', 5, CACHE_QUESTION),
            stored('mid', 3, CACHE_QUESTION),
        ];
        expect(closestAnswer(CACHE_QUESTION, tied)?.key).toBe('new');
    });
});
