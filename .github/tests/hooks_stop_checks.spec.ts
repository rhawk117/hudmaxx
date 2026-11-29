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
import { afterEach, describe, test } from 'node:test';

import {
    createGitFixture,
    writeFixtureFile,
    type GitFixture,
} from './support/git_fixture';
import { EXIT_CODE, runScript } from './support/script_harness';

const HOOK_FILES = [
    '.claude/hooks/stop-checks.sh',
    '.claude/hooks/common.sh',
] as const;
const EXECUTABLE_MODE = 0o755;
const BLOCKED_EXIT_CODE = 2;
const OUTPUT_LINES = 40;
const FAILURE_LINES = 50;
const LAST_LINE = `output line ${String(FAILURE_LINES)}`;
const DROPPED_LINE = `output line ${String(FAILURE_LINES - OUTPUT_LINES)}\n`;

const PREK_CALL = 'run prek run --color never --group lint --files';
const TEST_CALL = 'run test';

interface Scenario {
    readonly fixture: GitFixture;
    readonly binDirectory: string;
    readonly bunLog: string;
}

const scenarios: Scenario[] = [];

afterEach(() => {
    for (const scenario of scenarios.splice(0)) {
        scenario.fixture.cleanup();
        rmSync(scenario.binDirectory, { recursive: true, force: true });
    }
});

/** A `bun` that logs one line per call and fails, printing numbered lines, when the call contains `failOn`. */
function writeFakeBun(binDirectory: string, logPath: string): void {
    const body = [
        '#!/usr/bin/env bash',
        `printf '%s\\n' "$*" >> '${logPath}'`,
        'if [[ -n "${FAKE_BUN_FAIL_ON:-}" && "$*" == *"$FAKE_BUN_FAIL_ON"* ]]; then',
        `  seq 1 ${String(FAILURE_LINES)} | sed 's/^/output line /'`,
        '  exit 1',
        'fi',
        '',
    ].join('\n');
    const executablePath = join(binDirectory, 'bun');
    writeFileSync(executablePath, body);
    chmodSync(executablePath, EXECUTABLE_MODE);
}

function createScenario(): Scenario {
    const fixture = createGitFixture({ files: HOOK_FILES, withOrigin: false });
    mkdirSync(join(fixture.directory, 'node_modules'));
    const binDirectory = mkdtempSync(join(tmpdir(), 'stop-checks-bin-'));
    const bunLog = join(binDirectory, 'bun.log');
    writeFakeBun(binDirectory, bunLog);
    const scenario = { fixture, binDirectory, bunLog };
    scenarios.push(scenario);
    return scenario;
}

function runHook(scenario: Scenario, stdin: string, failOn = '') {
    return runScript({
        scriptPath: join(
            scenario.fixture.directory,
            '.claude/hooks/stop-checks.sh',
        ),
        stdin,
        env: new Map([
            ['CLAUDE_PROJECT_DIR', scenario.fixture.directory],
            ['FAKE_BUN_FAIL_ON', failOn],
        ]),
        extraPathDirectories: [scenario.binDirectory],
    });
}

function bunCalls(scenario: Scenario): string[] {
    if (!existsSync(scenario.bunLog)) {
        return [];
    }
    return readFileSync(scenario.bunLog, 'utf8').trimEnd().split('\n');
}

function scenarioWithChange(relativePath: string): Scenario {
    const scenario = createScenario();
    writeFixtureFile(scenario.fixture.directory, relativePath, 'changed\n');
    return scenario;
}

void describe('stop-checks.sh', () => {
    void test('exits 0 without calling bun when stop_hook_active is true', () => {
        const scenario = scenarioWithChange('notes.md');

        const result = runHook(scenario, '{"stop_hook_active": true}');

        assert.deepEqual(
            [result.exitCode, bunCalls(scenario)],
            [EXIT_CODE.success, []],
        );
    });

    void test('exits 0 without calling bun when the tree is clean', () => {
        const scenario = createScenario();

        const result = runHook(scenario, '{}');

        assert.deepEqual(
            [result.exitCode, bunCalls(scenario)],
            [EXIT_CODE.success, []],
        );
    });

    void test('runs only the prek lint group when no .ts file changed', () => {
        const scenario = scenarioWithChange('notes.md');

        const result = runHook(scenario, '{}');

        assert.deepEqual(
            [result.exitCode, bunCalls(scenario)],
            [EXIT_CODE.success, [`${PREK_CALL} notes.md`]],
        );
    });

    void test('runs prek then the plugin tests when a .ts file changed', () => {
        const scenario = scenarioWithChange('src/example.ts');

        const result = runHook(scenario, '{}');

        assert.deepEqual(
            [result.exitCode, bunCalls(scenario)],
            [EXIT_CODE.success, [`${PREK_CALL} src/example.ts`, TEST_CALL]],
        );
    });

    void test('exits 2 with the tail of a failing prek run on stderr', () => {
        const scenario = scenarioWithChange('notes.md');

        const result = runHook(scenario, '{}', PREK_CALL);

        assert.equal(result.exitCode, BLOCKED_EXIT_CODE);
        assert.match(result.stderr, /prek lint hooks failed:/);
        assert.match(result.stderr, new RegExp(`${LAST_LINE}\\b`));
        assert.doesNotMatch(result.stderr, new RegExp(DROPPED_LINE));
    });

    void test('exits 2 when the plugin tests fail even though prek passed', () => {
        const scenario = scenarioWithChange('src/example.ts');

        const result = runHook(scenario, '{}', TEST_CALL);

        assert.equal(result.exitCode, BLOCKED_EXIT_CODE);
        assert.match(result.stderr, /Plugin tests \(make test\) failed:/);
    });
});
