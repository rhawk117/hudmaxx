// Renders the Markdown job summary of a `claude plugin test` run from the parsed report.

import type {
    ClaudeTestReport,
    Failure,
    RecognisedReport,
} from './claude_test_report';

const LISTED_FAILURES = 100;
const DURATION_DECIMALS = 2;
const LOG_TAIL_LINES = 60;
const MIN_FENCE_LENGTH = 3;

function escapeCell(text: string): string {
    return text
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('|', '\\|')
        .replaceAll('`', "'");
}

function firstLine(text: string): string {
    return text.split('\n', 1)[0] ?? '';
}

function renderOverview(report: RecognisedReport): string {
    const { reported } = report;
    const failed = reported.fail > 0 || report.failures.length > 0;
    const headline = failed
        ? `## :x: claude plugin test: ${String(Math.max(reported.fail, report.failures.length))} failed`
        : `## :white_check_mark: claude plugin test passed ${String(reported.pass)} tests`;
    const seconds = reported.durationSeconds.toFixed(DURATION_DECIMALS);
    const totals = [
        `**Passed** ${String(reported.pass)}`,
        `**Failed** ${String(reported.fail)}`,
        `**Tests** ${String(reported.tests)}`,
        `**Files** ${String(reported.files)}`,
        `**Duration** ${seconds}s`,
    ].join(' | ');
    return `${headline}\n\n${totals}`;
}

function renderRow(failure: Failure): string {
    const message = escapeCell(firstLine(failure.message));
    return `| \`${failure.file}\` | ${escapeCell(failure.test)} | ${message} |`;
}

function renderFailures(failures: readonly Failure[]): string {
    if (failures.length === 0) {
        return '';
    }
    const shown = failures.slice(0, LISTED_FAILURES);
    const lines = [
        '### Failing tests',
        '',
        '| File | Test | Message |',
        '| --- | --- | --- |',
        ...shown.map((failure) => renderRow(failure)),
    ];
    const hidden = failures.length - shown.length;
    if (hidden > 0) {
        lines.push('', `and ${String(hidden)} more, see the job log`);
    }
    return lines.join('\n');
}

export function renderSummary(report: ClaudeTestReport): string {
    if (report.kind === 'unrecognised') {
        return '## :warning: claude plugin test output was not recognised\n\nSee the job log.\n';
    }
    const sections = [renderOverview(report), renderFailures(report.failures)];
    return `${sections.filter((section) => section.length > 0).join('\n\n')}\n`;
}

function tail(text: string): string {
    return text.split(/\r?\n/).slice(-LOG_TAIL_LINES).join('\n');
}

function fenceFor(text: string): string {
    const runs = text.match(/`+/g) ?? [];
    const longest = Math.max(
        MIN_FENCE_LENGTH - 1,
        ...runs.map((run) => run.length),
    );
    return '`'.repeat(longest + 1);
}

export function renderUnrecognisedSummary(text: string): string {
    const logTail = tail(text);
    const fence = fenceFor(logTail);
    return `${renderSummary({ kind: 'unrecognised' })}\n${fence}text\n${logTail}\n${fence}\n`;
}

export function countsDisagree(report: RecognisedReport): boolean {
    const { totals, reported } = report;
    return (
        totals.pass !== reported.pass ||
        totals.fail !== reported.fail ||
        totals.tests !== reported.tests ||
        totals.files !== reported.files
    );
}
