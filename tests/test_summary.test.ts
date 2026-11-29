/**
 * The `claude plugin test` report parser and its Markdown summary.
 */
import { describe, expect, test } from 'claude-code/testing';

import {
    parseClaudeTestOutput,
    type RecognisedReport,
} from '../.github/actions/test-suite/claude_test_report';
import {
    countsDisagree,
    renderSummary,
    renderUnrecognisedSummary,
} from '../.github/actions/test-suite/summary_markdown';
import { FAILING_RUN, PASSING_RUN } from './support/claude_test_output';

function recognised(text: string): RecognisedReport {
    const report = parseClaudeTestOutput(text);
    if (report.kind !== 'recognised') {
        throw new Error('expected a recognised report');
    }
    return report;
}

function failureWithBody(body: readonly string[]): string {
    return [
        'a.test.ts:',
        '(fail) broken [1ms]',
        ...body,
        '',
        ' 0 pass',
        ' 1 fail',
        'Ran 1 test across 1 file. [1.00s]',
        '',
    ].join('\n');
}

function manyFailures(count: number): string {
    const failing = Array.from(
        { length: count },
        (_, index) => `(fail) case ${String(index)} [1ms]\n  boom`,
    );
    return [
        'a.test.ts:',
        ...failing,
        '',
        ` 0 pass`,
        ` ${String(count)} fail`,
        `Ran ${String(count)} tests across 1 file. [1.00s]`,
        '',
    ].join('\n');
}

describe('parseClaudeTestOutput', () => {
    test('reads per-file and per-test results of a passing run', () => {
        const report = recognised(PASSING_RUN);
        expect(report.files.map((entry) => entry.file)).toEqual([
            'tests/activity.test.ts',
            'tests/adapter_ui.test.ts',
        ]);
        expect(report.files[1]?.tests).toEqual([
            {
                name: 'createUi > shows a toast through the adapter',
                passed: true,
            },
            {
                name: 'truncate > returns an empty string for no columns',
                passed: true,
            },
        ]);
    });

    test('reports no failures for a passing run', () => {
        expect(recognised(PASSING_RUN).failures).toEqual([]);
    });

    test('reads the runner totals line values', () => {
        expect(recognised(PASSING_RUN).reported).toEqual({
            pass: 740,
            fail: 0,
            tests: 740,
            files: 95,
            durationSeconds: 28.09,
        });
    });

    test('counts totals from the parsed tests', () => {
        expect(recognised(PASSING_RUN).totals).toEqual({
            pass: 4,
            fail: 0,
            tests: 4,
            files: 2,
            durationSeconds: 28.09,
        });
    });

    test('names a failure with its file, test and message', () => {
        const report = recognised(FAILING_RUN);
        expect(report.failures).toEqual([
            {
                file: 'tests/explain_command.test.ts',
                test: 'explainCommand > a 400,000-character command is explained fast and stays high risk',
                message: expect.stringContaining('Expected: < 100'),
            },
        ]);
    });

    test('keeps passing lines out of a failure message', () => {
        const report = recognised(FAILING_RUN);
        expect(report.failures[0]?.message).not.toContain('(pass)');
    });

    test('counts one failure in the reported and parsed totals', () => {
        const report = recognised(FAILING_RUN);
        expect(report.reported.fail).toBe(1);
        expect(report.totals.fail).toBe(1);
    });

    test('keeps passing tests that follow a failure in the same file', () => {
        const entry = recognised(FAILING_RUN).files[1];
        expect(entry?.tests.map((item) => item.passed)).toEqual([false, true]);
    });

    test('keeps an indented 3 fail line inside a failure message', () => {
        const report = recognised(
            failureWithBody(['  expected:', '  3 fail', '  after']),
        );
        expect(report.failures[0]?.message).toBe('expected:\n3 fail\nafter');
        expect(report.reported.fail).toBe(1);
    });

    test('keeps an indented 2 fail line and reports the runner fail count', () => {
        const report = recognised(failureWithBody(['  2 fail']));
        expect(report.failures[0]?.message).toBe('2 fail');
        expect(report.reported.fail).toBe(1);
    });

    test('reads a duration printed in milliseconds', () => {
        const report = recognised(
            'a.test.ts:\n(pass) x [1ms]\n\n 1 pass\n 0 fail\nRan 1 test across 1 file. [250.00ms]\n',
        );
        expect(report.reported.durationSeconds).toBe(0.25);
    });

    test('returns unrecognised for output that is not a test run', () => {
        expect(parseClaudeTestOutput('Error: plugin not found')).toEqual({
            kind: 'unrecognised',
        });
        expect(parseClaudeTestOutput('')).toEqual({ kind: 'unrecognised' });
    });
});

describe('renderSummary', () => {
    test('a passing run gets a totals line and no failure table', () => {
        const markdown = renderSummary(parseClaudeTestOutput(PASSING_RUN));
        expect(markdown).toContain('claude plugin test passed 740 tests');
        expect(markdown).toContain('**Duration** 28.09s');
    });

    test('a passing run renders no failure table', () => {
        const markdown = renderSummary(parseClaudeTestOutput(PASSING_RUN));
        expect(markdown).not.toContain('Failing tests');
    });

    test('a failing run lists each failing test in a table', () => {
        const markdown = renderSummary(parseClaudeTestOutput(FAILING_RUN));
        expect(markdown).toContain('1 failed');
        expect(markdown).toContain('| File | Test | Message |');
    });

    test('a failing run renders the failing test row', () => {
        const markdown = renderSummary(parseClaudeTestOutput(FAILING_RUN));
        expect(markdown).toContain(
            '| `tests/explain_command.test.ts` | explainCommand > a 400,000-character command is explained fast and stays high risk | AssertionError: expect(received).toBeLessThan() |',
        );
    });

    test('table cells escape pipes', () => {
        const markdown = renderSummary(
            parseClaudeTestOutput(
                'a.test.ts:\n(fail) a | b [1ms]\n  boom\n\n 0 pass\n 1 fail\nRan 1 test across 1 file. [1.00s]\n',
            ),
        );
        expect(markdown).toContain('a \\| b');
    });

    test('more than 100 failures end with an and-N-more line', () => {
        const markdown = renderSummary(
            parseClaudeTestOutput(manyFailures(101)),
        );
        expect(markdown).toContain('and 1 more, see the job log');
        expect(markdown).not.toContain('case 100');
    });

    test('unrecognised output renders a warning', () => {
        expect(renderSummary({ kind: 'unrecognised' })).toContain(
            'not recognised',
        );
    });
});

describe('countsDisagree', () => {
    test('is false when parsed counts match the runner totals', () => {
        const report = recognised(
            'a.test.ts:\n(pass) x [1ms]\n\n 1 pass\n 0 fail\nRan 1 test across 1 file. [250.00ms]\n',
        );
        expect(countsDisagree(report)).toBe(false);
    });

    test('is true when parsed counts differ from the runner totals', () => {
        expect(countsDisagree(recognised(PASSING_RUN))).toBe(true);
    });
});

describe('renderUnrecognisedSummary', () => {
    test('shows the warning and the whole log when it is short', () => {
        const markdown = renderUnrecognisedSummary('line one\nline two');
        expect(markdown).toContain('not recognised');
        expect(markdown).toContain('```text\nline one\nline two\n```');
    });

    test('fences the tail with more backticks than the log contains', () => {
        const markdown = renderUnrecognisedSummary('a\n```\nb');
        expect(markdown).toContain('````text\na\n```\nb\n````\n');
    });

    test('keeps only the last 60 lines of a longer log', () => {
        const lines = Array.from(
            { length: 100 },
            (_, index) => `row ${String(index)}`,
        );
        const markdown = renderUnrecognisedSummary(lines.join('\n'));
        expect(markdown).toContain('row 99');
        expect(markdown).toContain('row 40');
    });

    test('drops lines before the last 60 of a longer log', () => {
        const lines = Array.from(
            { length: 100 },
            (_, index) => `row ${String(index)}`,
        );
        const markdown = renderUnrecognisedSummary(lines.join('\n'));
        expect(markdown).not.toContain('row 39\n');
    });
});
