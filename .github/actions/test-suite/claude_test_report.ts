/**
 * Parses the text `claude plugin test` prints into per-file and per-test
 * results. Pure text in, plain data out: it imports nothing, so the test kit
 * can load it.
 */

export interface TestResult {
    readonly name: string;
    readonly passed: boolean;
}

export interface FileResult {
    readonly file: string;
    readonly tests: readonly TestResult[];
}

export interface Failure {
    readonly file: string;
    readonly test: string;
    readonly message: string;
}

export interface Totals {
    readonly pass: number;
    readonly fail: number;
    readonly tests: number;
    readonly files: number;
    readonly durationSeconds: number;
}

export interface RecognisedReport {
    readonly kind: 'recognised';
    readonly files: readonly FileResult[];
    readonly failures: readonly Failure[];
    /** Counted from the per-test lines that were parsed. */
    readonly totals: Totals;
    /** The values on the runner's own totals lines. */
    readonly reported: Totals;
}

export interface UnrecognisedReport {
    readonly kind: 'unrecognised';
}

export type ClaudeTestReport = RecognisedReport | UnrecognisedReport;

interface FileBuilder {
    readonly file: string;
    readonly tests: TestResult[];
}

interface OpenFailure {
    readonly file: string;
    readonly test: string;
    readonly lines: string[];
}

interface Counts {
    pass: number;
    fail: number;
    ran: Omit<Totals, 'pass' | 'fail'> | undefined;
}

const FILE_HEADER = /^([^\s(].*\.[cm]?[jt]sx?):$/;
const TEST_LINE = /^\((pass|fail)\) (.+?)(?: \[[\d.]+m?s\])?$/;
const PASS_TOTAL = /^\s*(\d+) pass$/;
const FAIL_TOTAL = /^\s*(\d+) fail$/;
const RAN_LINE = /^Ran (\d+) tests? across (\d+) files?\. \[([\d.]+)(ms|s)\]$/;
const MILLISECONDS_PER_SECOND = 1000;

function toSeconds(amount: string, unit: string): number {
    const value = Number(amount);
    return unit === 'ms' ? value / MILLISECONDS_PER_SECOND : value;
}

function readCount(line: string, pattern: RegExp): number | undefined {
    const match = pattern.exec(line);
    return match?.[1] === undefined ? undefined : Number(match[1]);
}

function readRan(line: string): Counts['ran'] {
    const match = RAN_LINE.exec(line);
    if (match?.[1] === undefined || match[2] === undefined) {
        return undefined;
    }
    return {
        tests: Number(match[1]),
        files: Number(match[2]),
        durationSeconds: toSeconds(match[3] ?? '0', match[4] ?? 's'),
    };
}

function messageOf(open: OpenFailure): Failure {
    return {
        file: open.file,
        test: open.test,
        message: open.lines
            .map((line) => line.trim())
            .join('\n')
            .trim(),
    };
}

function countTests(files: readonly FileResult[]): Totals {
    const tests = files.flatMap((entry) => entry.tests);
    const fail = tests.filter((test) => !test.passed).length;
    return {
        pass: tests.length - fail,
        fail,
        tests: tests.length,
        files: files.length,
        durationSeconds: 0,
    };
}

interface ParseState {
    readonly files: FileBuilder[];
    readonly failures: Failure[];
    readonly counts: Counts;
    open: OpenFailure | undefined;
}

function closeFailure(state: ParseState): void {
    if (state.open) {
        state.failures.push(messageOf(state.open));
        state.open = undefined;
    }
}

function takeTotals(state: ParseState, line: string): boolean {
    const pass = readCount(line, PASS_TOTAL);
    const fail = readCount(line, FAIL_TOTAL);
    const ran = readRan(line);
    if (pass === undefined && fail === undefined && !ran) {
        return false;
    }
    closeFailure(state);
    state.counts.pass = pass ?? state.counts.pass;
    state.counts.fail = fail ?? state.counts.fail;
    state.counts.ran = ran ?? state.counts.ran;
    return true;
}

function takeDetail(state: ParseState, line: string): boolean {
    if (!state.open || !/^\s/.test(line)) {
        return false;
    }
    state.open.lines.push(line);
    return true;
}

function takeFileHeader(state: ParseState, line: string): boolean {
    const header = FILE_HEADER.exec(line)?.[1];
    if (header === undefined) {
        return false;
    }
    state.files.push({ file: header, tests: [] });
    return true;
}

function takeTest(state: ParseState, line: string): void {
    const current = state.files.at(-1);
    const match = TEST_LINE.exec(line);
    const name = match?.[2];
    if (!current || name === undefined) {
        return;
    }
    const passed = match?.[1] === 'pass';
    current.tests.push({ name, passed });
    if (!passed) {
        state.open = { file: current.file, test: name, lines: [] };
    }
}

function readLine(state: ParseState, line: string): void {
    if (takeTotals(state, line) || takeDetail(state, line)) {
        return;
    }
    closeFailure(state);
    if (!takeFileHeader(state, line)) {
        takeTest(state, line);
    }
}

export function parseClaudeTestOutput(text: string): ClaudeTestReport {
    const state: ParseState = {
        files: [],
        failures: [],
        counts: { pass: 0, fail: 0, ran: undefined },
        open: undefined,
    };
    for (const line of text.split(/\r?\n/)) {
        readLine(state, line);
    }
    closeFailure(state);

    const { ran, pass, fail } = state.counts;
    if (!ran) {
        return { kind: 'unrecognised' };
    }
    return {
        kind: 'recognised',
        files: state.files,
        failures: state.failures,
        totals: {
            ...countTests(state.files),
            durationSeconds: ran.durationSeconds,
        },
        reported: { pass, fail, ...ran },
    };
}
