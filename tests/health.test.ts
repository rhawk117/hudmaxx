/**
 * Session health grading: worst of the context, cache, loop and pace checks.
 */
import { describe, expect, test } from 'claude-code/testing';

import { DEFAULT_CONFIG } from '../src/signals/config';
import { gradeHealth } from '../src/signals/health';
import type { HealthInput } from '../src/signals/health';

const THRESHOLDS = DEFAULT_CONFIG.thresholds;
const HOUR_MS = 3_600_000;

function input(overrides: Partial<HealthInput>): HealthInput {
    return {
        contextPercent: 10,
        isCacheCold: false,
        recacheTokens: 0,
        missesInWindow: 0,
        loop: null,
        paces: [],
        ...overrides,
    };
}

describe('gradeHealth', () => {
    test('grades context by the configured boundaries', () => {
        const grade = (percent: number) =>
            gradeHealth(input({ contextPercent: percent }), THRESHOLDS).grade;
        expect(grade(49)).toBe('A');
        expect(grade(50)).toBe('B');
        expect(grade(69)).toBe('B');
        expect(grade(70)).toBe('C');
        expect(grade(84)).toBe('C');
        expect(grade(85)).toBe('D');
        expect(grade(91)).toBe('D');
        expect(grade(92)).toBe('F');
    });

    test('a null context percent grades A with no reason', () => {
        const health = gradeHealth(input({ contextPercent: null }), THRESHOLDS);
        expect(health.grade).toBe('A');
        expect(health.reason).toBe('');
    });

    test('a cold cache with a large re-cache grades D', () => {
        const health = gradeHealth(
            input({ isCacheCold: true, recacheTokens: 60_000 }),
            THRESHOLDS,
        );
        expect(health.grade).toBe('D');
        expect(health.reason).toBe('cache cold, 60k to re-cache');
    });

    test('a cold cache with a small re-cache stays A', () => {
        const health = gradeHealth(
            input({ isCacheCold: true, recacheTokens: 100 }),
            THRESHOLDS,
        );
        expect(health.grade).toBe('A');
    });

    test('a recent miss grades C', () => {
        const health = gradeHealth(input({ missesInWindow: 1 }), THRESHOLDS);
        expect(health.grade).toBe('C');
        expect(health.reason).toContain('cache miss');
    });

    test('a loop at the repeat count grades D', () => {
        const loop = { tool: 'Bash', count: 3 };
        const health = gradeHealth(input({ loop }), THRESHOLDS);
        expect(health.grade).toBe('D');
        expect(health.reason).toContain('Bash');
    });

    test('pace grades D only above the limit with the reset far off', () => {
        const fast = { ratio: 2, percentUsed: 80, percentElapsed: 40 };
        const far = gradeHealth(
            input({ paces: [{ ...fast, msToReset: 2 * HOUR_MS }] }),
            THRESHOLDS,
        );
        const near = gradeHealth(
            input({ paces: [{ ...fast, msToReset: HOUR_MS / 2 }] }),
            THRESHOLDS,
        );
        const atLimit = gradeHealth(
            input({
                paces: [{ ...fast, ratio: 1.5, msToReset: 2 * HOUR_MS }],
            }),
            THRESHOLDS,
        );
        expect(far.grade).toBe('D');
        expect(near.grade).toBe('A');
        expect(atLimit.grade).toBe('A');
    });

    test('takes the worst grade and keeps check order on ties', () => {
        const health = gradeHealth(
            input({
                contextPercent: 75,
                missesInWindow: 1,
                loop: { tool: 'Read', count: 4 },
            }),
            THRESHOLDS,
        );
        expect(health.grade).toBe('D');
        expect(health.reason).toContain('Read');
        const tie = gradeHealth(
            input({ contextPercent: 90, loop: { tool: 'Read', count: 4 } }),
            THRESHOLDS,
        );
        expect(tie.reason).toContain('context');
        expect(tie.checks.map((c) => c.name)).toEqual([
            'context',
            'cache',
            'loop',
            'pace',
        ]);
    });

    test('follows thresholds changed in the configuration', () => {
        const strict = { ...THRESHOLDS, contextGradeB: 10, loopRepeatCount: 2 };
        expect(gradeHealth(input({ contextPercent: 20 }), strict).grade).toBe(
            'B',
        );
        const loop = { tool: 'Bash', count: 2 };
        expect(gradeHealth(input({ loop }), strict).grade).toBe('D');
    });
});
