/**
 * Git collector: a session start and a turn complete leave the branch, the
 * ahead count, the dirty flag and the pull request review state in state.
 * Outside a repository the git facts stay null. The kit answers $.state only
 * inside hooks, so writes are captured through a stub of the state write.
 */
import type { GitState, On, TurnCompleteInput } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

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

interface Stubs {
    git: () => GitState | null;
    ghCalls: () => number;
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

const REPO: Repo = {
    isInside: true,
    status: ' M a\n M b\n M c\n?? d\n',
    gh: { exitCode: 0, stdout: '{"reviewDecision":"APPROVED"}' },
};

function stubGit(on: On, repo: Repo): Stubs {
    let latest: GitState | null = null;
    let ghCalls = 0;
    const held = new Map<string, unknown>();
    on('turn.complete', () => ({ text: '' }));
    on('classic.SessionStart', () => ({}));
    on('clock.now', () => ({ value: 1_000 }));
    if (repo.isInside) {
        on('vcs.detect', () => ({
            vcs: 'git',
            root: '/',
            mainRoot: null,
            revision: null,
            branch: 'main',
            defaultBranch: 'main',
            remote: null,
        }));
    }
    on('process.run', (_api, e) => {
        const argv = (e as unknown as { argv: string[] }).argv;
        if (argv[0] === 'gh') {
            ghCalls += 1;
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
    return { git: () => latest, ghCalls: () => ghCalls };
}

async function settle(): Promise<void> {
    for (let turn = 0; turn < SETTLE_TURNS; turn += 1) {
        await Promise.resolve();
    }
}

describe('collectGit', () => {
    test('records branch, ahead, dirty and review state after a turn', async ($, on) => {
        const seen = stubGit(on, REPO);
        await $.turn.complete(COMPLETE);
        await settle();
        expect(seen.git()).toEqual({
            branch: 'main',
            ahead: 2,
            isDirty: true,
            changed: 3,
            untracked: 1,
            prState: 'APPROVED',
        });
    });

    test('holds zero counts and a clean flag for a clean tree', async ($, on) => {
        const seen = stubGit(on, { ...REPO, status: '' });
        await $.turn.complete(COMPLETE);
        await settle();
        expect(seen.git()?.changed).toBe(0);
        expect(seen.git()?.untracked).toBe(0);
        expect(seen.git()?.isDirty).toBe(false);
    });

    test('asks gh at most once per interval', async ($, on) => {
        const seen = stubGit(on, REPO);
        await $.turn.complete(COMPLETE);
        await $.turn.complete(COMPLETE);
        await settle();
        expect(seen.ghCalls()).toBe(1);
    });

    test('leaves the review state null when gh fails', async ($, on) => {
        const seen = stubGit(on, {
            ...REPO,
            gh: { exitCode: 1, stdout: '' },
        });
        await $.classic.SessionStart({ source: 'startup' });
        await settle();
        expect(seen.git()?.branch).toBe('main');
        expect(seen.git()?.prState).toBeNull();
    });

    test('leaves every fact null outside a repository', async ($, on) => {
        const seen = stubGit(on, { ...REPO, isInside: false });
        await $.turn.complete(COMPLETE);
        await settle();
        expect(seen.git()?.branch ?? null).toBeNull();
        expect(seen.git()?.changed ?? null).toBeNull();
        expect(seen.git()?.untracked ?? null).toBeNull();
        expect(seen.ghCalls()).toBe(0);
    });
});
