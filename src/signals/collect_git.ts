/**
 * Git collector: at session start and after each turn completes, records the
 * branch, how far it is ahead of its upstream, whether the tree is dirty and
 * the pull request review state. The review state comes from gh, which reaches
 * the network, so it is read at most once per interval and never awaited by
 * the hook. Outside a repository every git fact is null. Nothing here draws.
 */
import type { EngineInterface, On } from 'claude-code';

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
type StartSource = 'startup' | 'resume' | 'clear' | 'compact' | 'fork';

const START_SOURCES: StartSource[] = [
    'startup',
    'resume',
    'clear',
    'compact',
    'fork',
];
const GIT_ENV = { GIT_OPTIONAL_LOCKS: '0' };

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
    if (result === null || result.code !== 0) {
        return null;
    }
    const count = Number.parseInt(result.stdout.trim(), 10);
    return Number.isNaN(count) ? null : count;
}

async function readDirty(processes: Processes): Promise<boolean | null> {
    const result = await processes.run('git', ['status', '--porcelain'], {
        env: GIT_ENV,
    });
    if (result === null || result.code !== 0) {
        return null;
    }
    return result.stdout.trim() !== '';
}

async function readReviewState(processes: Processes): Promise<string | null> {
    const result = await processes.run('gh', [
        'pr',
        'view',
        '--json',
        'reviewDecision',
    ]);
    if (result === null || result.code !== 0) {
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
    const isEmpty =
        current.branch === null &&
        current.ahead === null &&
        current.isDirty === null &&
        current.prState === null;
    if (isEmpty) {
        return;
    }
    await deps.state.git.update(() => ({
        branch: null,
        ahead: null,
        isDirty: null,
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
    const isDirty = await readDirty(deps.processes);
    await deps.state.git.update((current) => ({
        ...current,
        branch: copy.branch,
        ahead,
        isDirty,
    }));
    if (await isReviewDue(deps, throttle)) {
        refreshReviewState(deps).catch(() => undefined);
    }
}

export function registerCollectGit(on: On): void {
    const throttle: PrThrottle = { lastAt: null };

    // NOTE:: the matchers keep these hooks distinct from the other collectors'.
    on(
        'classic.SessionStart',
        { source: START_SOURCES },
        async ($, e, next) => {
            try {
                await collectGit(createDeps($), throttle);
            } catch {
                // NOTE:: a collector that throws must never break the session.
            }
            return next(e);
        },
    );

    on('turn.complete', { isAborted: [false, true] }, async ($, e, next) => {
        try {
            await collectGit(createDeps($), throttle);
        } catch {
            // NOTE:: a collector that throws must never break a turn.
        }
        return next(e);
    });
}
