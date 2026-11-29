/**
 * Git collector: a session start and a turn complete leave the branch, the
 * ahead count, the dirty flag and the pull request review state in state.
 * Outside a repository the git facts stay null. The cores run against the
 * in-memory state and small fakes of the other adapters; one wiring test per
 * event goes through the kit, which answers $.state only inside hooks, so
 * those writes are captured through a stub of the state write.
 */
import type { GitState, On, TurnCompleteInput } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import type { ProcessResult } from '../src/adapter/process';
import type { Vcs } from '../src/adapter/vcs';
import { refreshGitWith } from '../src/signals/collect_git';
import type { GitDeps } from '../src/signals/collect_git';
import { createFakeState } from './support/fake_state';

const COMPLETE: TurnCompleteInput = {
    answer: '',
    durationMs: 1,
    isAborted: false,
    turnId: 't1',
    reason: 'answer',
};

interface StateWrite {
    key: string;
    value: unknown;
}

interface Repo {
    isInside: boolean;
    status: string;
    gh: { exitCode: number; stdout: string };
}

const TAIL = {
    stderr: '',
    isStdoutTruncated: false,
    isStderrTruncated: false,
};
const SETTLE_TURNS = 50;
const NOW = 1_000;
const INTERVAL_MS = 60_000;
const MAX_TIMEOUT_MS = 2000;

const REPO: Repo = {
    isInside: true,
    status: ' M a\n M b\n M c\n?? d\n',
    gh: { exitCode: 0, stdout: '{"reviewDecision":"APPROVED","number":41}' },
};

type VcsWorkingCopy = NonNullable<Awaited<ReturnType<Vcs['detect']>>>;

const COPY: VcsWorkingCopy = {
    vcs: 'git',
    root: '/',
    mainRoot: null,
    revision: null,
    branch: 'main',
    defaultBranch: 'main',
    remote: null,
};

interface Fixture {
    deps: GitDeps;
    ghCalls: () => number;
    timeouts: () => Array<number | undefined>;
    logs: () => string[];
}

function createFixture(repo: Repo, clockAt: () => number = () => NOW): Fixture {
    let ghCalls = 0;
    const timeouts: Array<number | undefined> = [];
    const logs: string[] = [];
    async function run(
        command: string,
        args: readonly string[],
        init?: { timeoutMs?: number },
    ): Promise<ProcessResult | null> {
        await Promise.resolve();
        timeouts.push(init?.timeoutMs);
        if (command === 'gh') {
            ghCalls += 1;
            return { code: repo.gh.exitCode, stdout: repo.gh.stdout };
        }
        const isAhead = args[0] === 'rev-list';
        return { code: 0, stdout: isAhead ? '2\n' : repo.status };
    }
    const deps = {
        state: createFakeState(),
        vcs: {
            detect: () => Promise.resolve(repo.isInside ? COPY : null),
        },
        process: { run },
        clock: {
            now: () => Promise.resolve(clockAt()),
            every: () => () => undefined,
            after: () => () => undefined,
        },
        ui: {
            log: (text: string) => {
                logs.push(text);
            },
        },
    } as unknown as GitDeps;
    return {
        deps,
        ghCalls: () => ghCalls,
        timeouts: () => timeouts,
        logs: () => logs,
    };
}

async function settle(): Promise<void> {
    for (let turn = 0; turn < SETTLE_TURNS; turn += 1) {
        await Promise.resolve();
    }
}

async function refresh(fixture: Fixture): Promise<void> {
    await refreshGitWith(fixture.deps);
    await settle();
}

function stubGit(on: On, repo: Repo): () => GitState | null {
    let latest: GitState | null = null;
    const held = new Map<string, unknown>();
    on('turn.complete', () => ({ text: '' }));
    on('classic.SessionStart', () => ({}));
    on('clock.now', () => ({ value: NOW }));
    on('vcs.detect', () => ({ ...COPY }));
    on('process.run', (_api, e) => {
        const argv = (e as unknown as { argv: string[] }).argv;
        if (argv[0] === 'gh') {
            return { value: { ...TAIL, ...repo.gh } };
        }
        const isAhead = argv[1] === 'rev-list';
        const stdout = isAhead ? '2\n' : repo.status;
        return { value: { ...TAIL, exitCode: 0, stdout } };
    });
    on('state.get', (_api, e) => {
        const key = (e as unknown as StateWrite).key;
        return { value: { value: held.get(key), version: 1 } };
    });
    on('state.set', (_api, e) => {
        const write = e as unknown as StateWrite;
        held.set(write.key, write.value);
        if (write.key === 'git') {
            latest = write.value as GitState;
        }
        return { value: { isSet: true, version: 1 } };
    });
    return () => latest;
}

describe('refreshGitWith', () => {
    test('shares one four second deadline and skips a call with no time left', async () => {
        let at = NOW;
        const fixture = createFixture(REPO, () => {
            const value = at;
            at += 3000;
            return value;
        });
        await refresh(fixture);
        const [first, second] = fixture.timeouts();
        expect(first).toBe(1000);
        expect(second).toBeUndefined();
        expect(fixture.timeouts()).toHaveLength(1);
        expect(fixture.ghCalls()).toBe(0);
    });

    test('gives every git and gh call a timeout of at most two seconds', async () => {
        const fixture = createFixture(REPO);
        await refresh(fixture);
        expect(fixture.timeouts()).toHaveLength(3);
        for (const timeoutMs of fixture.timeouts()) {
            expect(timeoutMs).toBeLessThanOrEqual(MAX_TIMEOUT_MS);
        }
    });

    test('records branch, ahead, dirty and review state', async () => {
        const fixture = createFixture(REPO);
        await refresh(fixture);
        expect(await fixture.deps.state.git.get()).toEqual({
            branch: 'main',
            ahead: 2,
            isDirty: true,
            changed: 3,
            untracked: 1,
            prState: 'APPROVED',
            prNumber: 41,
            prCheckedAt: NOW,
        });
    });

    test('holds zero counts and a clean flag for a clean tree', async () => {
        const fixture = createFixture({ ...REPO, status: '' });
        await refresh(fixture);
        const git = await fixture.deps.state.git.get();
        expect(git.changed).toBe(0);
        expect(git.untracked).toBe(0);
        expect(git.isDirty).toBe(false);
    });

    test('asks gh at most once per interval', async () => {
        const fixture = createFixture(REPO);
        await refresh(fixture);
        await refresh(fixture);
        expect(fixture.ghCalls()).toBe(1);
    });

    test('asks gh again once the interval has passed', async () => {
        let at = NOW;
        const fixture = createFixture(REPO, () => at);
        await refresh(fixture);
        at += INTERVAL_MS;
        await refresh(fixture);
        expect(fixture.ghCalls()).toBe(2);
    });

    test('asks gh again only after the interval has passed by a millisecond', async () => {
        let at = NOW;
        const fixture = createFixture(REPO, () => at);
        await refresh(fixture);
        at += INTERVAL_MS - 1;
        await refresh(fixture);
        expect(fixture.ghCalls()).toBe(1);
        at += 2;
        await refresh(fixture);
        expect(fixture.ghCalls()).toBe(2);
    });

    test('leaves the review state null when gh fails', async () => {
        const fixture = createFixture({
            ...REPO,
            gh: { exitCode: 1, stdout: '' },
        });
        await refresh(fixture);
        const git = await fixture.deps.state.git.get();
        expect(git.branch).toBe('main');
        expect(git.prState).toBeNull();
        expect(git.prNumber).toBeNull();
    });

    test('logs a gh answer that cannot be read and keeps the other facts', async () => {
        const fixture = createFixture({
            ...REPO,
            gh: { exitCode: 0, stdout: 'not json' },
        });
        await refresh(fixture);
        const git = await fixture.deps.state.git.get();
        expect(git.prState).toBeNull();
        expect(git.prNumber).toBeNull();
        expect(git.branch).toBe('main');
        expect(fixture.logs()).toHaveLength(1);
    });

    test('leaves every fact null outside a repository', async () => {
        const fixture = createFixture({ ...REPO, isInside: false });
        await refresh(fixture);
        const git = await fixture.deps.state.git.get();
        expect(git.branch).toBeNull();
        expect(git.changed).toBeNull();
        expect(git.untracked).toBeNull();
        expect(fixture.ghCalls()).toBe(0);
    });

    test('clears facts recorded earlier when the tree is no longer a repository', async () => {
        const fixture = createFixture(REPO);
        await refresh(fixture);
        const outside = createFixture({ ...REPO, isInside: false });
        await outside.deps.state.git.update(() => ({
            branch: 'main',
            ahead: 2,
            isDirty: true,
            changed: 3,
            untracked: 1,
            prState: 'APPROVED',
            prNumber: 41,
            prCheckedAt: NOW,
        }));
        await refresh(outside);
        expect((await outside.deps.state.git.get()).branch).toBeNull();
    });
});

describe('collectGit wiring', () => {
    test('a turn complete records the git facts', async ($, on) => {
        const latest = stubGit(on, REPO);
        await $.turn.complete(COMPLETE);
        await settle();
        expect(latest()?.branch).toBe('main');
        expect(latest()?.ahead).toBe(2);
        expect(latest()?.changed).toBe(3);
    });

    test('a session start records the git facts', async ($, on) => {
        const latest = stubGit(on, REPO);
        await $.classic.SessionStart({ source: 'startup' });
        await settle();
        expect(latest()?.branch).toBe('main');
        expect(latest()?.isDirty).toBe(true);
    });
});
