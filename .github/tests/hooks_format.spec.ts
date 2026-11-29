import assert from 'node:assert/strict';
import {
    chmodSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';

import { EXIT_CODE, repositoryPath, runScript } from './support/script_harness';

const HOOK_PATH = repositoryPath('.claude', 'hooks', 'format.sh');
const EXECUTABLE_MODE = 0o755;
const LINTER_PROBLEMS_EXIT = 1;
const LINTER_CRASH_EXIT = 3;
const PRETTIER_FAILURE_EXIT = 2;
const PRETTIER_COMPLAINT = 'prettier syntax error at line 3';

const FAKE_BUN = `#!/usr/bin/env bash
printf '%s\\n' "$2" >> "$FAKE_BUN_LOG"
case "$2" in
  prettier) echo "$FAKE_PRETTIER_OUTPUT" >&2; exit "$FAKE_PRETTIER_STATUS" ;;
  *) exit "$FAKE_LINTER_STATUS" ;;
esac
`;

interface Fixture {
    readonly projectDirectory: string;
    readonly binDirectory: string;
    readonly logPath: string;
}

interface Behavior {
    readonly prettierStatus: number;
    readonly linterStatus: number;
}

const SUCCEEDS: Behavior = {
    prettierStatus: EXIT_CODE.success,
    linterStatus: EXIT_CODE.success,
};

const scratchDirectories: string[] = [];

after(() => {
    for (const directory of scratchDirectories) {
        rmSync(directory, { recursive: true });
    }
});

function scratchDirectory(): string {
    const directory = mkdtempSync(join(tmpdir(), 'format-spec-'));
    scratchDirectories.push(directory);
    return directory;
}

function createFixtureWithoutNodeModules(): Fixture {
    const root = scratchDirectory();
    const projectDirectory = join(root, 'project');
    const binDirectory = join(root, 'bin');
    mkdirSync(projectDirectory);
    mkdirSync(binDirectory);
    const bunPath = join(binDirectory, 'bun');
    writeFileSync(bunPath, FAKE_BUN);
    chmodSync(bunPath, EXECUTABLE_MODE);
    return { projectDirectory, binDirectory, logPath: join(root, 'bun.log') };
}

function createFixture(): Fixture {
    const fixture = createFixtureWithoutNodeModules();
    mkdirSync(join(fixture.projectDirectory, 'node_modules'));
    return fixture;
}

function writeProjectFile(fixture: Fixture, name: string): string {
    const filePath = join(fixture.projectDirectory, name);
    writeFileSync(filePath, 'content\n');
    return filePath;
}

function runHook(fixture: Fixture, filePath: string, behavior: Behavior) {
    return runScript({
        scriptPath: HOOK_PATH,
        stdin: JSON.stringify({ ['tool_input']: { ['file_path']: filePath } }),
        env: new Map([
            ['CLAUDE_PROJECT_DIR', fixture.projectDirectory],
            ['FAKE_BUN_LOG', fixture.logPath],
            ['FAKE_PRETTIER_OUTPUT', PRETTIER_COMPLAINT],
            ['FAKE_PRETTIER_STATUS', String(behavior.prettierStatus)],
            ['FAKE_LINTER_STATUS', String(behavior.linterStatus)],
        ]),
        extraPathDirectories: [fixture.binDirectory],
    });
}

function bunCalls(fixture: Fixture): string[] {
    if (!existsSync(fixture.logPath)) {
        return [];
    }
    return readFileSync(fixture.logPath, 'utf8').trim().split('\n');
}

void describe('format.sh', () => {
    void test('exits 0 without calling bun for an unsupported extension', () => {
        const fixture = createFixture();
        const filePath = writeProjectFile(fixture, 'notes.txt');

        const result = runHook(fixture, filePath, SUCCEEDS);

        assert.deepEqual(
            { exitCode: result.exitCode, calls: bunCalls(fixture) },
            { exitCode: EXIT_CODE.success, calls: [] },
        );
    });

    void test('exits 0 without calling bun for a path outside the project', () => {
        const fixture = createFixture();
        const outside = join(scratchDirectory(), 'outside.ts');
        writeFileSync(outside, 'content\n');

        const result = runHook(fixture, outside, SUCCEEDS);

        assert.deepEqual(
            { exitCode: result.exitCode, calls: bunCalls(fixture) },
            { exitCode: EXIT_CODE.success, calls: [] },
        );
    });

    void test('exits 0 without calling bun for a parent reference out of the project', () => {
        const fixture = createFixture();
        const outside = `${fixture.projectDirectory}/../outside.ts`;
        writeFileSync(outside, 'content\n');

        const result = runHook(fixture, outside, SUCCEEDS);

        assert.deepEqual(
            { exitCode: result.exitCode, calls: bunCalls(fixture) },
            { exitCode: EXIT_CODE.success, calls: [] },
        );
    });

    void test('exits 0 without calling bun when node_modules is missing', () => {
        const fixture = createFixtureWithoutNodeModules();
        const filePath = writeProjectFile(fixture, 'a.ts');

        const result = runHook(fixture, filePath, SUCCEEDS);

        assert.deepEqual(
            { exitCode: result.exitCode, calls: bunCalls(fixture) },
            { exitCode: EXIT_CODE.success, calls: [] },
        );
    });

    void test('runs Prettier, ESLint, then Prettier again for a .ts edit', () => {
        const fixture = createFixture();
        const filePath = writeProjectFile(fixture, 'a.ts');

        const result = runHook(fixture, filePath, SUCCEEDS);

        assert.deepEqual(
            { exitCode: result.exitCode, calls: bunCalls(fixture) },
            {
                exitCode: EXIT_CODE.success,
                calls: ['prettier', 'eslint', 'prettier'],
            },
        );
    });

    void test('exits 2 with Prettier output on stderr when Prettier fails', () => {
        const fixture = createFixture();
        const filePath = writeProjectFile(fixture, 'a.json');

        const result = runHook(fixture, filePath, {
            ...SUCCEEDS,
            prettierStatus: PRETTIER_FAILURE_EXIT,
        });

        assert.deepEqual(
            {
                exitCode: result.exitCode,
                mentionsOutput: result.stderr.includes(PRETTIER_COMPLAINT),
            },
            { exitCode: PRETTIER_FAILURE_EXIT, mentionsOutput: true },
        );
    });

    void test('exits 2 when the linter exits 1', () => {
        const fixture = createFixture();
        const filePath = writeProjectFile(fixture, 'a.ts');

        const result = runHook(fixture, filePath, {
            ...SUCCEEDS,
            linterStatus: LINTER_PROBLEMS_EXIT,
        });

        assert.equal(result.exitCode, PRETTIER_FAILURE_EXIT);
    });

    void test('exits 1 when the linter exits with another non-zero code', () => {
        const fixture = createFixture();
        const filePath = writeProjectFile(fixture, 'a.ts');

        const result = runHook(fixture, filePath, {
            ...SUCCEEDS,
            linterStatus: LINTER_CRASH_EXIT,
        });

        assert.equal(result.exitCode, EXIT_CODE.failure);
    });
});
