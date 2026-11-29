import assert from 'node:assert/strict';
import {
    chmodSync,
    existsSync,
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
    runGit,
    writeFixtureFile,
    type GitFixture,
} from './support/git_fixture';
import {
    EXIT_CODE,
    repositoryPath,
    runScript,
    type ScriptResult,
} from './support/script_harness';

const RELEASE_FILES = ['.github/scripts/release.sh', 'scripts/log.sh'] as const;
const EXECUTABLE_MODE = 0o755;
const JSON_INDENT = 2;
const CURRENT_VERSION = '1.2.3';
const NEXT_PATCH_VERSION = '1.2.4';
const CURRENT_TAG = `v${CURRENT_VERSION}`;
const NEXT_TAG = `v${NEXT_PATCH_VERSION}`;

interface ScenarioOptions {
    readonly pluginVersion: string;
    readonly tagged: boolean;
}

interface Scenario {
    readonly fixture: GitFixture;
    readonly originDirectory: string;
    readonly binDirectory: string;
    readonly bunLog: string;
    readonly ghLog: string;
}

const HEALTHY: ScenarioOptions = {
    pluginVersion: CURRENT_VERSION,
    tagged: true,
};

const scenarios: Scenario[] = [];

afterEach(() => {
    for (const scenario of scenarios.splice(0)) {
        scenario.fixture.cleanup();
        rmSync(scenario.binDirectory, { recursive: true, force: true });
    }
});

function writeExecutable(path: string, lines: readonly string[]): void {
    writeFileSync(path, `${lines.join('\n')}\n`);
    chmodSync(path, EXECUTABLE_MODE);
}

/** A `bun` that logs its calls and makes `pm version patch` bump the patch number in package.json. */
function writeFakeBun(binDirectory: string, logPath: string): void {
    writeExecutable(join(binDirectory, 'bun'), [
        '#!/usr/bin/env bash',
        `printf '%s\\n' "$*" >> '${logPath}'`,
        'if [[ "$1 $2" == "pm version" ]]; then',
        '  IFS=. read -r major minor patch <<< "$(jq -r .version package.json)"',
        '  jq --arg v "$major.$minor.$((patch + 1))" \'.version = $v\' package.json > package.json.tmp',
        '  mv package.json.tmp package.json',
        'fi',
    ]);
}

/** A `gh` that logs one line per argument and a `--` line per call, and whose `release view` exits with FAKE_GH_VIEW_EXIT. */
function writeFakeGh(binDirectory: string, logPath: string): void {
    writeExecutable(join(binDirectory, 'gh'), [
        '#!/usr/bin/env bash',
        `printf '%s\\n' "$@" '--' >> '${logPath}'`,
        'if [[ "$1 $2" == "release view" ]]; then',
        '  exit "${FAKE_GH_VIEW_EXIT:-1}"',
        'fi',
    ]);
}

function manifestText(version: string): string {
    return `${JSON.stringify({ name: 'fixture', version }, null, JSON_INDENT)}\n`;
}

function createScenario(options: ScenarioOptions): Scenario {
    const fixture = createGitFixture({
        files: RELEASE_FILES,
        withOrigin: true,
    });
    const { directory, originDirectory } = fixture;
    assert.ok(originDirectory !== undefined);
    writeFixtureFile(directory, 'package.json', manifestText(CURRENT_VERSION));
    writeFixtureFile(
        directory,
        '.claude-plugin/plugin.json',
        manifestText(options.pluginVersion),
    );
    writeFixtureFile(directory, 'bun.lock', '{}\n');
    runGit(directory, ['add', '--all']);
    runGit(directory, ['commit', '--message', 'manifests']);
    runGit(directory, ['push', 'origin', 'main']);
    if (options.tagged) {
        runGit(directory, ['tag', CURRENT_TAG]);
        runGit(directory, ['push', 'origin', CURRENT_TAG]);
    }
    const binDirectory = mkdtempSync(join(tmpdir(), 'release-bin-'));
    const bunLog = join(binDirectory, 'bun.log');
    const ghLog = join(binDirectory, 'gh.log');
    writeFakeBun(binDirectory, bunLog);
    writeFakeGh(binDirectory, ghLog);
    const scenario = {
        fixture,
        originDirectory,
        binDirectory,
        bunLog,
        ghLog,
    };
    scenarios.push(scenario);
    return scenario;
}

const PERMITTED_CONTEXT = new Map([
    ['GITHUB_EVENT_NAME', 'workflow_dispatch'],
    ['GITHUB_REF', 'refs/heads/main'],
    ['REPOSITORY_IS_FORK', 'false'],
    ['VERSION_BUMP', 'patch'],
    ['FAKE_GH_VIEW_EXIT', '1'],
]);

/** Runs release.sh inside the fixture repository; the git work tree variables make `git rev-parse --show-toplevel` resolve there. */
function runRelease(
    scenario: Scenario,
    overrides: ReadonlyMap<string, string>,
): ScriptResult {
    const { directory } = scenario.fixture;
    return runScript({
        scriptPath: repositoryPath('.github', 'scripts', 'release.sh'),
        stdin: '',
        env: new Map([
            ...PERMITTED_CONTEXT,
            ...overrides,
            ['GIT_DIR', join(directory, '.git')],
            ['GIT_WORK_TREE', directory],
        ]),
        extraPathDirectories: [scenario.binDirectory],
    });
}

function originRefs(scenario: Scenario): string {
    return runGit(scenario.originDirectory, ['for-each-ref']);
}

function originFile(scenario: Scenario, path: string): string {
    return runGit(scenario.originDirectory, ['show', `main:${path}`]);
}

function manifestVersion(text: string): unknown {
    const parsed: unknown = JSON.parse(text);
    if (
        typeof parsed !== 'object' ||
        parsed === null ||
        !('version' in parsed)
    ) {
        return undefined;
    }
    return parsed.version;
}

function readLog(path: string): readonly string[] {
    return existsSync(path) ? readFileSync(path, 'utf8').split('\n') : [];
}

function assertRefusedWithoutPushing(
    options: ScenarioOptions,
    overrides: ReadonlyMap<string, string>,
): void {
    const scenario = createScenario(options);
    const refsBefore = originRefs(scenario);

    const result = runRelease(scenario, overrides);

    assert.equal(result.exitCode, EXIT_CODE.failure);
    assert.equal(originRefs(scenario), refsBefore);
}

const refusedContexts = [
    {
        name: 'an event other than workflow_dispatch',
        options: HEALTHY,
        overrides: new Map([['GITHUB_EVENT_NAME', 'push']]),
    },
    {
        name: 'a ref other than main',
        options: HEALTHY,
        overrides: new Map([['GITHUB_REF', 'refs/heads/topic']]),
    },
    {
        name: 'a fork',
        options: HEALTHY,
        overrides: new Map([['REPOSITORY_IS_FORK', 'true']]),
    },
    {
        name: 'an invalid bump',
        options: HEALTHY,
        overrides: new Map([['VERSION_BUMP', 'huge']]),
    },
    {
        name: 'a plugin manifest version that differs from package.json',
        options: { ...HEALTHY, pluginVersion: '0.0.1' },
        overrides: new Map<string, string>(),
    },
    {
        name: 'a missing previous release tag',
        options: { ...HEALTHY, tagged: false },
        overrides: new Map<string, string>(),
    },
];

void describe('release.sh', () => {
    for (const { name, options, overrides } of refusedContexts) {
        void test(`exits 1 and pushes nothing for ${name}`, () => {
            assertRefusedWithoutPushing(options, overrides);
        });
    }

    void test('exits 1 and pushes nothing for a dirty working tree', () => {
        const scenario = createScenario(HEALTHY);
        writeFixtureFile(scenario.fixture.directory, 'stray.txt', 'dirty\n');
        const refsBefore = originRefs(scenario);

        const result = runRelease(scenario, new Map());

        assert.equal(result.exitCode, EXIT_CODE.failure);
        assert.equal(originRefs(scenario), refsBefore);
    });

    void test('pushes one release commit and its tag for a patch bump', () => {
        const scenario = createScenario(HEALTHY);
        const commitsBefore = Number(
            runGit(scenario.originDirectory, ['rev-list', '--count', 'main']),
        );

        const result = runRelease(scenario, new Map());

        const origin = scenario.originDirectory;
        assert.equal(result.exitCode, EXIT_CODE.success);
        assert.equal(
            Number(runGit(origin, ['rev-list', '--count', 'main'])),
            commitsBefore + 1,
        );
        assert.equal(
            runGit(origin, ['log', '-1', '--format=%s', 'main']).trim(),
            `release: ${NEXT_TAG}`,
        );
        assert.equal(
            runGit(origin, ['rev-parse', `${NEXT_TAG}^{commit}`]),
            runGit(origin, ['rev-parse', 'main']),
        );
        assert.deepEqual(
            [
                manifestVersion(originFile(scenario, 'package.json')),
                manifestVersion(
                    originFile(scenario, '.claude-plugin/plugin.json'),
                ),
            ],
            [NEXT_PATCH_VERSION, NEXT_PATCH_VERSION],
        );
    });

    void test('creates the GitHub release against the pushed tag', () => {
        const scenario = createScenario(HEALTHY);

        runRelease(scenario, new Map());

        assert.deepEqual(readLog(scenario.ghLog), [
            'release',
            'view',
            NEXT_TAG,
            '--',
            'release',
            'create',
            NEXT_TAG,
            '--title',
            `Release ${NEXT_TAG}`,
            '--generate-notes',
            '--verify-tag',
            '--',
            '',
        ]);
    });

    void test('recover makes no commit and skips release creation when the release exists', () => {
        const scenario = createScenario(HEALTHY);
        const refsBefore = originRefs(scenario);
        const headBefore = runGit(scenario.fixture.directory, [
            'rev-parse',
            'HEAD',
        ]);

        const result = runRelease(
            scenario,
            new Map([
                ['VERSION_BUMP', 'recover'],
                ['FAKE_GH_VIEW_EXIT', '0'],
            ]),
        );

        assert.equal(result.exitCode, EXIT_CODE.success);
        assert.equal(originRefs(scenario), refsBefore);
        assert.equal(
            runGit(scenario.fixture.directory, ['rev-parse', 'HEAD']),
            headBefore,
        );
        assert.deepEqual(readLog(scenario.ghLog), [
            'release',
            'view',
            CURRENT_TAG,
            '--',
            '',
        ]);
    });
});
