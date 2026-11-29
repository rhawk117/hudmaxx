import { spawnSync } from 'node:child_process';
import {
    copyFileSync,
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { repositoryPath } from './script_harness';

const GIT_IDENTITY = {
    ['GIT_AUTHOR_NAME']: 'Fixture',
    ['GIT_AUTHOR_EMAIL']: 'fixture@example.invalid',
    ['GIT_COMMITTER_NAME']: 'Fixture',
    ['GIT_COMMITTER_EMAIL']: 'fixture@example.invalid',
};

export interface GitFixtureOptions {
    /** Repository-relative paths copied from this repository into the fixture and committed. */
    readonly files: readonly string[];
    /** Adds a bare repository as `origin` and pushes the first commit to it. */
    readonly withOrigin: boolean;
}

export interface GitFixture {
    readonly directory: string;
    readonly originDirectory: string | undefined;
    readonly cleanup: () => void;
}

export function runGit(directory: string, args: readonly string[]): string {
    const result = spawnSync('git', ['-C', directory, ...args], {
        encoding: 'utf8',
        env: { ...process.env, ...GIT_IDENTITY },
    });
    if (result.status !== 0) {
        throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout;
}

export function writeFixtureFile(
    directory: string,
    relativePath: string,
    content: string,
): void {
    const target = join(directory, relativePath);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
}

function copyIntoFixture(directory: string, relativePath: string): void {
    const target = join(directory, relativePath);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(repositoryPath(relativePath), target);
}

function addOrigin(directory: string): string {
    const originDirectory = mkdtempSync(join(tmpdir(), 'git-origin-'));
    runGit(originDirectory, ['init', '--bare', '--initial-branch=main']);
    runGit(directory, ['remote', 'add', 'origin', originDirectory]);
    runGit(directory, ['push', '--set-upstream', 'origin', 'main']);
    return originDirectory;
}

/** Builds a temp repository on `main` with the chosen files copied in and committed, so a script run inside it cannot touch this repository. */
export function createGitFixture(options: GitFixtureOptions): GitFixture {
    const directory = mkdtempSync(join(tmpdir(), 'git-fixture-'));
    runGit(directory, ['init', '--initial-branch=main']);
    runGit(directory, ['config', 'commit.gpgsign', 'false']);
    for (const relativePath of options.files) {
        copyIntoFixture(directory, relativePath);
    }
    runGit(directory, ['add', '--all']);
    runGit(directory, ['commit', '--allow-empty', '--message', 'fixture']);
    const originDirectory = options.withOrigin
        ? addOrigin(directory)
        : undefined;
    return {
        directory,
        originDirectory,
        cleanup: () => {
            rmSync(directory, { recursive: true, force: true });
            if (originDirectory !== undefined) {
                rmSync(originDirectory, { recursive: true, force: true });
            }
        },
    };
}
