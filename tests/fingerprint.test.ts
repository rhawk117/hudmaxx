/**
 * Tool-call fingerprints and loop detection.
 */
import { describe, expect, test } from 'claude-code/testing';

import {
    countFingerprint,
    detectLoop,
    fingerprint,
} from '../src/signals/fingerprint';

describe('fingerprint', () => {
    test('ignores object key order at every depth', () => {
        const first = fingerprint('Edit', {
            a: 1,
            b: { c: 2, d: [1, { e: 3, f: 4 }] },
        });
        const second = fingerprint('Edit', {
            b: { d: [1, { f: 4, e: 3 }], c: 2 },
            a: 1,
        });
        expect(first).toBe(second);
    });

    test('differs by tool and by input', () => {
        const base = fingerprint('Read', { path: 'a' });
        expect(fingerprint('Write', { path: 'a' })).not.toBe(base);
        expect(fingerprint('Read', { path: 'b' })).not.toBe(base);
    });

    test('ignores the Bash description but not its command', () => {
        const first = fingerprint('Bash', { command: 'ls', description: 'a' });
        const second = fingerprint('Bash', { command: 'ls', description: 'b' });
        const other = fingerprint('Bash', { command: 'pwd', description: 'a' });
        expect(first).toBe(second);
        expect(other).not.toBe(first);
    });

    test('keeps the description for tools other than Bash', () => {
        const first = fingerprint('Task', { prompt: 'x', description: 'a' });
        const second = fingerprint('Task', { prompt: 'x', description: 'b' });
        expect(first).not.toBe(second);
    });

    test('handles undefined and primitive inputs', () => {
        expect(fingerprint('Bash', undefined)).toBe(fingerprint('Bash', null));
        expect(fingerprint('Bash', 'ls')).toMatch(/^f[0-9a-f]{8}$/);
    });
});

describe('countFingerprint', () => {
    test('returns a new record and leaves the input alone', () => {
        const before = { abc: 1 };
        const after = countFingerprint(before, 'abc');
        expect(after).toEqual({ abc: 2 });
        expect(before).toEqual({ abc: 1 });
        expect(countFingerprint(after, 'xyz')).toEqual({ abc: 2, xyz: 1 });
    });
});

describe('detectLoop', () => {
    test('flags the third identical call and not the second', () => {
        const print = fingerprint('Read', { path: 'a' });
        let counts: Record<string, number> = {};
        const facts = [];
        for (let call = 0; call < 3; call += 1) {
            counts = countFingerprint(counts, print);
            facts.push(detectLoop(counts[print] ?? 0, 'Read', 3));
        }
        expect(facts).toEqual([null, null, { tool: 'Read', count: 3 }]);
    });
});
