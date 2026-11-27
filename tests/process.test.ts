/**
 * Process and repository adapters: a stubbed run returns its exit code and
 * output, and a missing binary or a non-repository folder yields null.
 */
import type { EngineInterface, VcsWorkingCopy } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import { createProcesses } from '../src/adapter/process';
import { createVcs } from '../src/adapter/vcs';

const NOT_FOUND = 127;

function processHost(
    run: (argv: readonly string[]) => Promise<unknown>,
): Pick<EngineInterface, 'process'> {
    // NOTE:: the stand-in implements only the one member the adapter calls.
    return { process: { run } } as unknown as Pick<EngineInterface, 'process'>;
}

function vcsHost(
    detect: (input: { path: string }) => Promise<unknown>,
): Pick<EngineInterface, 'vcs'> {
    return { vcs: { detect } } as unknown as Pick<EngineInterface, 'vcs'>;
}

describe('createProcesses', () => {
    test('returns the exit code and output of the run', async () => {
        let seen: readonly string[] = [];
        const processes = createProcesses(
            processHost((argv) => {
                seen = argv;
                return Promise.resolve({
                    exitCode: NOT_FOUND,
                    stdout: 'out',
                    stderr: '',
                });
            }),
        );
        const result = await processes.run('git', ['status']);
        expect(result).toEqual({ code: NOT_FOUND, stdout: 'out' });
        expect(seen).toEqual(['git', 'status']);
    });

    test('yields null when the command cannot be started', async () => {
        const processes = createProcesses(
            processHost(() => Promise.reject(new Error('ENOENT'))),
        );
        expect(await processes.run('nope', [])).toBeNull();
    });
});

describe('createVcs', () => {
    test('returns the working copy of a repository', async () => {
        const copy = { vcs: 'git', root: '/r' } as unknown as VcsWorkingCopy;
        const vcs = createVcs(vcsHost(() => Promise.resolve(copy)));
        expect(await vcs.detect('/r')).toBe(copy);
    });

    test('yields null outside a repository or on failure', async () => {
        const none = createVcs(vcsHost(() => Promise.resolve(null)));
        expect(await none.detect('/x')).toBeNull();
        const broken = createVcs(vcsHost(() => Promise.reject(new Error('x'))));
        expect(await broken.detect('/x')).toBeNull();
    });
});
