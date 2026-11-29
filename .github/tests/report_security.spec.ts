import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { describe, test } from 'node:test';

import { createGitFixture, writeFixtureFile } from './support/git_fixture';
import { EXIT_CODE } from './support/script_harness';

const SCRIPT = '.github/scripts/report-security.sh';
const LOG_UTILITIES = 'scripts/log.sh';
const ISSUE_TITLE = '[SECURITY] Weekly Supply Chain Audit Failed';
const BOT_LOGIN = 'github-actions[bot]';
const OTHER_LOGIN = 'someone-else';
const OPEN_ISSUE_NUMBER = 7;
const OPEN_ISSUE_TEXT = String(OPEN_ISSUE_NUMBER);
const LISTED_FINDINGS = 25;
const FINDINGS_ABOVE_LIMIT = LISTED_FINDINGS + 1;
const SARIF_NAME = 'results.sarif';
const SARIF_ARTIFACT = 'sarif-results';
const WORKFLOW_URL = 'https://github.example/owner/repo/actions/runs/42';
const EXECUTABLE_MODE = 0o755;

interface OpenIssue {
    readonly number: number;
    readonly title: string;
    readonly author: { readonly login: string };
}

interface Scenario {
    readonly auditResult: string;
    readonly issues: readonly OpenIssue[];
    readonly sarif: string | undefined;
}

interface Outcome {
    readonly exitCode: number;
    readonly stderr: string;
    readonly mutatingCalls: readonly string[];
    readonly summary: string;
    readonly report: string;
}

const FAKE_GH = `#!/usr/bin/env bash
printf '%s\\n' "$@" '--' >> "$FAKE_GH_LOG"
if [[ $1 == issue && $2 == list ]]; then
  filter=''
  while (($#)); do
    [[ $1 == --jq ]] && filter=$2
    shift
  done
  jq -r "$filter" < "$FAKE_GH_ISSUES"
elif [[ $1 == run && $2 == download ]]; then
  [[ -f $FAKE_GH_SARIF ]] || exit 1
  while (($#)); do
    [[ $1 == --dir ]] && directory=$2
    shift
  done
  cp "$FAKE_GH_SARIF" "$directory/${SARIF_NAME}"
fi
`;

function openIssue(login: string): OpenIssue {
    return {
        number: OPEN_ISSUE_NUMBER,
        title: ISSUE_TITLE,
        author: { login },
    };
}

function sarifWithResults(count: number): string {
    const results = Array.from({ length: count }, (_unused, index) => ({
        ruleId: `rule-${String(index)}`,
        level: 'error',
        message: { text: 'finding' },
    }));
    return JSON.stringify({ runs: [{ results }] });
}

function parseGhCalls(log: string): string[] {
    return log
        .split('\n--\n')
        .map((call) => call.split('\n').join(' ').trim())
        .filter((call) => call !== '');
}

function isMutating(call: string): boolean {
    return !call.startsWith('issue list') && !call.startsWith('run download');
}

function readIfPresent(path: string): string {
    try {
        return readFileSync(path, 'utf8');
    } catch {
        return '';
    }
}

function runReporter(scenario: Scenario): Outcome {
    const fixture = createGitFixture({
        files: [SCRIPT, LOG_UTILITIES],
        withOrigin: false,
    });
    const work = mkdtempSync(join(tmpdir(), 'report-security-'));
    try {
        const binDirectory = join(work, 'bin');
        const gh = join(binDirectory, 'gh');
        writeFixtureFile(binDirectory, 'gh', FAKE_GH);
        chmodSync(gh, EXECUTABLE_MODE);
        writeFixtureFile(work, 'issues.json', JSON.stringify(scenario.issues));
        if (scenario.sarif !== undefined) {
            writeFixtureFile(work, 'source.sarif', scenario.sarif);
        }
        const runnerTemp = join(work, 'runner');
        writeFixtureFile(runnerTemp, '.keep', '');
        const summaryPath = join(work, 'summary.md');
        const ghLog = join(work, 'gh.log');
        const env = new Map([
            ...Object.entries(process.env).flatMap(([key, value]) =>
                value === undefined ? [] : [[key, value] as const],
            ),
            ['PATH', `${binDirectory}${delimiter}${process.env.PATH ?? ''}`],
            ['GITHUB_SERVER_URL', 'https://github.example'],
            ['GITHUB_REPOSITORY', 'owner/repo'],
            ['GITHUB_RUN_ID', '42'],
            ['GITHUB_SHA', 'abc123'],
            ['GITHUB_STEP_SUMMARY', summaryPath],
            ['RUNNER_TEMP', runnerTemp],
            ['SARIF_NAME', SARIF_NAME],
            ['SARIF_ARTIFACT', SARIF_ARTIFACT],
            ['AUDIT_RESULT', scenario.auditResult],
            ['FAKE_GH_LOG', ghLog],
            ['FAKE_GH_ISSUES', join(work, 'issues.json')],
            ['FAKE_GH_SARIF', join(work, 'source.sarif')],
        ]);
        const result = spawnSync('bash', [join(fixture.directory, SCRIPT)], {
            cwd: fixture.directory,
            encoding: 'utf8',
            env: Object.fromEntries(env),
        });
        return {
            exitCode: result.status ?? EXIT_CODE.failure,
            stderr: result.stderr,
            mutatingCalls: parseGhCalls(readIfPresent(ghLog)).filter((call) =>
                isMutating(call),
            ),
            summary: readIfPresent(summaryPath),
            report: readIfPresent(join(runnerTemp, 'security-report.md')),
        };
    } finally {
        fixture.cleanup();
        rmSync(work, { recursive: true, force: true });
    }
}

const PASSED_LINE = `Weekly security audit passed: ${WORKFLOW_URL}\n`;

void describe('report-security.sh', () => {
    void test('closes the open bot issue as completed when the audit succeeds', () => {
        const outcome = runReporter({
            auditResult: 'success',
            issues: [openIssue(BOT_LOGIN)],
            sarif: undefined,
        });

        assert.deepEqual(
            {
                exitCode: outcome.exitCode,
                calls: outcome.mutatingCalls,
                summary: outcome.summary,
            },
            {
                exitCode: EXIT_CODE.success,
                calls: [
                    `issue close ${OPEN_ISSUE_TEXT} --reason completed --comment Weekly audit passed: ${WORKFLOW_URL}`,
                ],
                summary: PASSED_LINE,
            },
        );
    });

    void test('closes nothing when the audit succeeds and no bot issue is open', () => {
        const outcome = runReporter({
            auditResult: 'success',
            issues: [],
            sarif: undefined,
        });

        assert.deepEqual(
            {
                exitCode: outcome.exitCode,
                calls: outcome.mutatingCalls,
                summary: outcome.summary,
            },
            { exitCode: EXIT_CODE.success, calls: [], summary: PASSED_LINE },
        );
    });

    void test('creates an issue when the audit fails and no bot issue is open', () => {
        const outcome = runReporter({
            auditResult: 'failure',
            issues: [],
            sarif: sarifWithResults(1),
        });

        assert.equal(outcome.exitCode, EXIT_CODE.success, outcome.stderr);
        assert.deepEqual(
            outcome.mutatingCalls.map((call) => call.split(' --body-file')[0]),
            [`issue create --title ${ISSUE_TITLE}`],
        );
    });

    void test('edits the open bot issue when the audit fails', () => {
        const outcome = runReporter({
            auditResult: 'failure',
            issues: [openIssue(BOT_LOGIN)],
            sarif: sarifWithResults(1),
        });

        assert.equal(outcome.exitCode, EXIT_CODE.success, outcome.stderr);
        assert.deepEqual(
            outcome.mutatingCalls.map((call) => call.split(' --body-file')[0]),
            [`issue edit ${OPEN_ISSUE_TEXT}`],
        );
    });

    void test('ignores an open issue with the same title from another author', () => {
        const outcome = runReporter({
            auditResult: 'failure',
            issues: [openIssue(OTHER_LOGIN)],
            sarif: sarifWithResults(1),
        });

        assert.deepEqual(
            outcome.mutatingCalls.map((call) => call.split(' --body-file')[0]),
            [`issue create --title ${ISSUE_TITLE}`],
        );
    });

    void test('reports that no valid SARIF was generated when the artifact is missing', () => {
        const outcome = runReporter({
            auditResult: 'failure',
            issues: [],
            sarif: undefined,
        });

        assert.match(outcome.report, /No valid SARIF was generated/u);
    });

    void test('caps the listing at 25 findings above that count', () => {
        const outcome = runReporter({
            auditResult: 'failure',
            issues: [],
            sarif: sarifWithResults(FINDINGS_ABOVE_LIMIT),
        });

        assert.match(outcome.report, /Showing 25 findings/u);
    });

    void test('does not claim a cap at or below 25 findings', () => {
        const outcome = runReporter({
            auditResult: 'failure',
            issues: [],
            sarif: sarifWithResults(LISTED_FINDINGS),
        });

        assert.doesNotMatch(outcome.report, /Showing 25 findings/u);
    });
});
