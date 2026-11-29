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
import { describeFailure } from '../adapter/guard';
import type { Processes } from '../adapter/process';

export type GitDeps = Pick<Deps, 'state' | 'vcs' | 'process' | 'clock' | 'ui'>;

const GIT_TIMEOUT_MS = 2000;
const GIT_BUDGET_MS = 4000;

interface GitBudget {
    nextTimeout: () => Promise<number | null>;
}

async function startBudget(clock: Deps['clock']): Promise<GitBudget> {
    const startedAt = await clock.now();
    async function nextTimeout(): Promise<number | null> {
        const remaining = GIT_BUDGET_MS - ((await clock.now()) - startedAt);
        if (remaining <= 0) {
            return null;
        }
        return Math.min(GIT_TIMEOUT_MS, remaining);
    }
    return { nextTimeout };
}

const PR_INTERVAL_MS = 60_000;
const GIT_ENV: Record<string, string> = { ['GIT_OPTIONAL_LOCKS']: '0' };

async function readAhead(
    processes: Processes,
    budget: GitBudget,
): Promise<number | null> {
    const timeoutMs = await budget.nextTimeout();
    if (timeoutMs === null) {
        return null;
    }
    const result = await processes.run(
        'git',
        ['rev-list', '--count', '@{upstream}..HEAD'],
        { env: GIT_ENV, timeoutMs },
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

const NO_STATUS: StatusFacts = {
    changed: null,
    untracked: null,
    isDirty: null,
};

async function readStatus(
    processes: Processes,
    budget: GitBudget,
): Promise<StatusFacts> {
    const timeoutMs = await budget.nextTimeout();
    if (timeoutMs === null) {
        return NO_STATUS;
    }
    const result = await processes.run('git', ['status', '--porcelain'], {
        env: GIT_ENV,
        timeoutMs,
    });
    if (result?.code !== 0) {
        return NO_STATUS;
    }
    const { changed, untracked } = countStatus(result.stdout);
    return { changed, untracked, isDirty: changed + untracked > 0 };
}

interface PrFacts {
    prState: string | null;
    prNumber: number | null;
}

const NO_PR: PrFacts = { prState: null, prNumber: null };

async function readReviewState(
    processes: Processes,
    budget: GitBudget,
): Promise<PrFacts> {
    const timeoutMs = await budget.nextTimeout();
    if (timeoutMs === null) {
        return NO_PR;
    }
    const result = await processes.run(
        'gh',
        ['pr', 'view', '--json', 'reviewDecision,number'],
        { timeoutMs },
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

async function refreshReviewState(
    deps: GitDeps,
    budget: GitBudget,
): Promise<void> {
    let facts = NO_PR;
    try {
        facts = await readReviewState(deps.process, budget);
    } catch (error) {
        deps.ui.log(`hudmaxx readReviewState: ${describeFailure(error)}`);
    }
    await deps.state.git.update((current) => ({ ...current, ...facts }));
}

async function isReviewDue(deps: GitDeps): Promise<boolean> {
    const now = await deps.clock.now();
    const { prCheckedAt } = await deps.state.git.get();
    if (prCheckedAt !== null && now - prCheckedAt < PR_INTERVAL_MS) {
        return false;
    }
    await deps.state.git.update((current) => ({
        ...current,
        prCheckedAt: now,
    }));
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
        prCheckedAt: null,
    }));
}

export async function refreshGitWith(deps: GitDeps): Promise<void> {
    const copy = await deps.vcs.detect('.');
    if (copy === null) {
        await clearGit(deps);
        return;
    }
    const budget = await startBudget(deps.clock);
    const ahead = await readAhead(deps.process, budget);
    const status = await readStatus(deps.process, budget);
    const { changed, untracked, isDirty } = status;
    await deps.state.git.update((current) => ({
        ...current,
        branch: copy.branch,
        ahead,
        isDirty,
        changed,
        untracked,
    }));
    if (await isReviewDue(deps)) {
        refreshReviewState(deps, budget).catch((error: unknown) => {
            try {
                deps.ui.log(
                    `hudmaxx refreshReviewState: ${describeFailure(error)}`,
                );
            } catch {
                // NOTE:: a failing log call must not escape the detached promise
            }
        });
    }
}

export async function refreshGit($: EngineInterface): Promise<void> {
    await refreshGitWith(createDeps($));
}
