/**
 * Session health: each check grades itself, and the session takes the worst
 * grade with the reason of the check that set it. Every boundary comes from
 * the thresholds argument.
 */
import { formatTokens } from '../render/format';
import type { HealthThresholds } from './config';
import type { LoopFact } from './fingerprint';
import type { Pace } from './pace';

export type Grade = 'A' | 'B' | 'C' | 'D' | 'F';

export interface HealthInput {
    contextPercent: number | null;
    isCacheCold: boolean;
    recacheTokens: number;
    missesInWindow: number;
    loop: LoopFact | null;
    paces: readonly Pace[];
}

export interface HealthCheck {
    name: 'context' | 'cache' | 'loop' | 'pace';
    grade: Grade;
    reason: string;
}

export interface Health {
    grade: Grade;
    reason: string;
    checks: HealthCheck[];
}

const GRADE_ORDER: readonly Grade[] = ['A', 'B', 'C', 'D', 'F'];
const MS_PER_HOUR = 3_600_000;

function check(
    name: HealthCheck['name'],
    grade: Grade,
    reason: string,
): HealthCheck {
    return { name, grade, reason };
}

function checkContext(
    percent: number | null,
    thresholds: HealthThresholds,
): HealthCheck {
    if (percent === null) {
        return check('context', 'A', '');
    }
    const reason = `context ${String(Math.round(percent))}% full`;
    if (percent < thresholds.contextGradeB) {
        return check('context', 'A', reason);
    }
    if (percent < thresholds.contextGradeC) {
        return check('context', 'B', reason);
    }
    if (percent < thresholds.contextGradeD) {
        return check('context', 'C', reason);
    }
    if (percent < thresholds.contextGradeF) {
        return check('context', 'D', reason);
    }
    return check('context', 'F', reason);
}

function checkCache(
    input: HealthInput,
    thresholds: HealthThresholds,
): HealthCheck {
    if (
        input.isCacheCold &&
        input.recacheTokens >= thresholds.cacheColdRecacheTokens
    ) {
        const tokens = formatTokens(input.recacheTokens);
        return check('cache', 'D', `cache cold, ${tokens} to re-cache`);
    }
    if (input.missesInWindow > 0) {
        const window = String(thresholds.cacheMissWindow);
        return check('cache', 'C', `cache miss in the last ${window} requests`);
    }
    return check('cache', 'A', '');
}

function checkLoop(
    loop: LoopFact | null,
    thresholds: HealthThresholds,
): HealthCheck {
    if (loop !== null && loop.count >= thresholds.loopRepeatCount) {
        return check(
            'loop',
            'D',
            `${loop.tool} repeated ${String(loop.count)} times`,
        );
    }
    return check('loop', 'A', '');
}

function isPaceHot(pace: Pace, thresholds: HealthThresholds): boolean {
    const minMs = thresholds.paceResetMinHours * MS_PER_HOUR;
    return pace.ratio > thresholds.paceRatioLimit && pace.msToReset >= minMs;
}

function checkPace(
    paces: readonly Pace[],
    thresholds: HealthThresholds,
): HealthCheck {
    const hot = paces.find((pace) => isPaceHot(pace, thresholds));
    if (hot === undefined) {
        return check('pace', 'A', '');
    }
    return check('pace', 'D', `usage pace ${hot.ratio.toFixed(1)}x the limit`);
}

function rank(grade: Grade): number {
    return GRADE_ORDER.indexOf(grade);
}

export function gradeHealth(
    input: HealthInput,
    thresholds: HealthThresholds,
): Health {
    const checks = [
        checkContext(input.contextPercent, thresholds),
        checkCache(input, thresholds),
        checkLoop(input.loop, thresholds),
        checkPace(input.paces, thresholds),
    ];
    const worst = checks.reduce((acc, next) =>
        rank(next.grade) > rank(acc.grade) ? next : acc,
    );
    return { grade: worst.grade, reason: worst.reason, checks };
}
