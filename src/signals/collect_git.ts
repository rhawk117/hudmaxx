/**
 * Git collector: at session start and after each turn completes, records the
 * branch, how far it is ahead of its upstream, whether the tree is dirty and
 * the pull request review state. The review state comes from gh, which reaches
 * the network, so it is read at most once per interval and never awaited by
 * the hook. Outside a repository every git fact is null. Nothing here draws.
 */
import type { EngineInterface } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';
import type { Processes } from '../adapter/process';

export type GitDeps = Pick<Deps, 'state' | 'vcs' | 'process' | 'clock' | 'ui'>;

export interface PrThrottle {
    lastAt: number | null;
}

const PR_INTERVAL_MS = 60_000;
const GIT_TIMEOUT_MS = 2000;
const GIT_ENV: Record<string, string> = { ['GIT_OPTIONAL_LOCKS']: '0' };

const throttle: PrThrottle = { lastAt: null };

function describeFailure(error: unknown): string {
    if (error instanceof Error) {
        return error.message;
    }
    return String(error);
}

async function readAhead(processes: Processes): Promise<number | null> {
    const result = await processes.run(
        'git',
        ['rev-list', '--count', '@{upstream}..HEAD'],
        { env: GIT_ENV, timeoutMs: GIT_TIMEOUT_MS },
    );
    if (result?.code !== 0) {
        return null;
    }
    const count = Number(result.stdout.trim());
    return Number.isNaN(count) ? null : count;
}

interface StatusCounts {
    changed: number;
    untracked: number;
}

function countStatus(stdout: string): StatusCounts {
    const counts: StatusCounts = { changed: 0, untracked: 0 };
    for (const line of stdout.split('\n')) {
        if (line.startsWith('??')) {
            counts.untracked += 1;
        } else if (line.trim() !== '') {
            counts.changed += 1;
        }
    }
    return counts;
}

interface StatusFacts {
    changed: number | null;
    untracked: number | null;
    isDirty: boolean | null;
}

async function readStatus(processes: Processes): Promise<StatusFacts> {
    const result = await processes.run('git', ['status', '--porcelain'], {
        env: GIT_ENV,
        timeoutMs: GIT_TIMEOUT_MS,
    });
    if (result?.code !== 0) {
        return { changed: null, untracked: null, isDirty: null };
    }
    const { changed, untracked } = countStatus(result.stdout);
    return { changed, untracked, isDirty: changed + untracked > 0 };
}

interface PrFacts {
    prState: string | null;
    prNumber: number | null;
}

const NO_PR: PrFacts = { prState: null, prNumber: null };

async function readReviewState(processes: Processes): Promise<PrFacts> {
    const result = await processes.run(
        'gh',
        ['pr', 'view', '--json', 'reviewDecision,number'],
        { timeoutMs: GIT_TIMEOUT_MS },
    );
    if (result?.code !== 0) {
        return NO_PR;
    }
    const parsed = JSON.parse(result.stdout) as {
        reviewDecision?: unknown;
        number?: unknown;
    };
    const { reviewDecision, number } = parsed;
    return {
        prState:
            typeof reviewDecision === 'string' && reviewDecision !== ''
                ? reviewDecision
                : null,
        prNumber: typeof number === 'number' ? number : null,
    };
}

async function refreshReviewState(deps: GitDeps): Promise<void> {
    let facts = NO_PR;
    try {
        facts = await readReviewState(deps.process);
    } catch (error) {
        deps.ui.log(`hudmaxx readReviewState: ${describeFailure(error)}`);
    }
    await deps.state.git.update((current) => ({ ...current, ...facts }));
}

async function isReviewDue(
    deps: GitDeps,
    throttle: PrThrottle,
): Promise<boolean> {
    const now = await deps.clock.now();
    if (throttle.lastAt !== null && now - throttle.lastAt < PR_INTERVAL_MS) {
        return false;
    }
    throttle.lastAt = now;
    return true;
}

async function clearGit(deps: GitDeps): Promise<void> {
    const current = await deps.state.git.get();
    const values = Object.values(current);
    if (values.every((value) => value === null)) {
        return;
    }
    await deps.state.git.update(() => ({
        branch: null,
        ahead: null,
        isDirty: null,
        changed: null,
        untracked: null,
        prState: null,
        prNumber: null,
    }));
}

export async function refreshGitWith(
    deps: GitDeps,
    throttle: PrThrottle,
): Promise<void> {
    const copy = await deps.vcs.detect('.');
    if (copy === null) {
        await clearGit(deps);
        return;
    }
    const ahead = await readAhead(deps.process);
    const status = await readStatus(deps.process);
    const { changed, untracked, isDirty } = status;
    await deps.state.git.update((current) => ({
        ...current,
        branch: copy.branch,
        ahead,
        isDirty,
        changed,
        untracked,
    }));
    if (await isReviewDue(deps, throttle)) {
        refreshReviewState(deps).catch((error: unknown) => {
            deps.ui.log(
                `hudmaxx refreshReviewState: ${describeFailure(error)}`,
            );
        });
    }
}

export async function refreshGit($: EngineInterface): Promise<void> {
    await refreshGitWith(createDeps($), throttle);
}
