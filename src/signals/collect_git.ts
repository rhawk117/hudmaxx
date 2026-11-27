/**
 * Git collector: at session start and after each turn completes, records the
 * branch, how far it is ahead of its upstream, whether the tree is dirty and
 * the pull request review state. The review state comes from gh, which reaches
 * the network, so it is read at most once per interval and never awaited by
 * the hook. Outside a repository every git fact is null. Nothing here draws.
 */
import type { EngineInterface } from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { createProcesses } from '../adapter/process';
import type { Processes } from '../adapter/process';
import { createState } from '../adapter/state';
import type { HudState as State } from '../adapter/state';
import { createVcs } from '../adapter/vcs';
import type { Vcs } from '../adapter/vcs';

export interface GitDeps {
    state: State;
    vcs: Vcs;
    processes: Processes;
    clock: Clock;
}

interface PrThrottle {
    lastAt: number | null;
}

const PR_INTERVAL_MS = 60_000;
const GIT_ENV: Record<string, string> = { ['GIT_OPTIONAL_LOCKS']: '0' };

const throttle: PrThrottle = { lastAt: null };

function createDeps($: EngineInterface): GitDeps {
    return {
        state: createState($),
        vcs: createVcs($),
        processes: createProcesses($),
        clock: createClock($),
    };
}

async function readAhead(processes: Processes): Promise<number | null> {
    const result = await processes.run(
        'git',
        ['rev-list', '--count', '@{upstream}..HEAD'],
        { env: GIT_ENV },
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
    });
    if (result?.code !== 0) {
        return { changed: null, untracked: null, isDirty: null };
    }
    const { changed, untracked } = countStatus(result.stdout);
    return { changed, untracked, isDirty: changed + untracked > 0 };
}

async function readReviewState(processes: Processes): Promise<string | null> {
    const result = await processes.run('gh', [
        'pr',
        'view',
        '--json',
        'reviewDecision',
    ]);
    if (result?.code !== 0) {
        return null;
    }
    const parsed = JSON.parse(result.stdout) as { reviewDecision?: unknown };
    const decision = parsed.reviewDecision;
    if (typeof decision !== 'string' || decision === '') {
        return null;
    }
    return decision;
}

async function refreshReviewState(deps: GitDeps): Promise<void> {
    let prState: string | null = null;
    try {
        prState = await readReviewState(deps.processes);
    } catch {
        // NOTE:: a gh answer that cannot be read counts as no pull request.
    }
    await deps.state.git.update((current) => ({ ...current, prState }));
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
    }));
}

async function collectGit(deps: GitDeps, throttle: PrThrottle): Promise<void> {
    const copy = await deps.vcs.detect('.');
    if (copy === null) {
        await clearGit(deps);
        return;
    }
    const ahead = await readAhead(deps.processes);
    const status = await readStatus(deps.processes);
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
        refreshReviewState(deps).catch(() => undefined);
    }
}

export async function refreshGit($: EngineInterface): Promise<void> {
    try {
        await collectGit(createDeps($), throttle);
    } catch {
        // NOTE:: a collector that throws must never break the hook.
    }
}
