/**
 * Finds the most similar past question. Similarity is word overlap
 * (Jaccard) after lowercasing and dropping filler words. Pure.
 */
import type { StoredAnswer } from '../adapter/state';

export const MATCH_THRESHOLD = 0.5;

const FILLER_WORDS: ReadonlySet<string> = new Set([
    'a',
    'an',
    'the',
    'is',
    'are',
    'do',
    'does',
    'i',
    'we',
    'you',
    'it',
    'to',
    'of',
    'and',
    'or',
    'please',
]);

function wordSet(text: string): Set<string> {
    const words = text
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((word) => word !== '' && !FILLER_WORDS.has(word));
    return new Set(words);
}

export function similarity(a: string, b: string): number {
    const left = wordSet(a);
    const right = wordSet(b);
    let shared = 0;
    for (const word of left) {
        if (right.has(word)) {
            shared += 1;
        }
    }
    const total = left.size + right.size - shared;
    if (total === 0) {
        return 0;
    }
    return shared / total;
}

interface Scored {
    answer: StoredAnswer;
    score: number;
}

function isBetterMatch(candidate: Scored, best: Scored | null): boolean {
    if (candidate.score < MATCH_THRESHOLD || candidate.score === 0) {
        return false;
    }
    if (best === null || candidate.score > best.score) {
        return true;
    }
    return (
        candidate.score === best.score && candidate.answer.at > best.answer.at
    );
}

export function closestAnswer(
    question: string,
    past: readonly StoredAnswer[],
): StoredAnswer | null {
    let best: Scored | null = null;
    for (const answer of past) {
        const candidate = {
            answer,
            score: similarity(question, answer.question),
        };
        if (isBetterMatch(candidate, best)) {
            best = candidate;
        }
    }
    return best === null ? null : best.answer;
}
