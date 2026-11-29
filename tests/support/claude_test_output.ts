/**
 * Trimmed excerpts of real `claude plugin test` output, exact in line format,
 * for the report parser's tests. Built from lines so the leading spaces on the
 * totals lines survive the formatter.
 */

export const PASSING_RUN = [
    '',
    'tests/activity.test.ts:',
    '(pass) primaryActivity > phases without a running tool [27.51ms]',
    '(pass) primaryActivity > the running tool wins and shows its target [41.73ms]',
    '',
    'tests/adapter_ui.test.ts:',
    '(pass) createUi > shows a toast through the adapter [50.43ms]',
    '(pass) truncate > returns an empty string for no columns [1.69ms]',
    '',
    ' 740 pass',
    ' 0 fail',
    'Ran 740 tests across 95 files. [28.09s]',
    '',
].join('\n');

export const FAILING_RUN = [
    '',
    'tests/activity.test.ts:',
    '(pass) primaryActivity > phases without a running tool [27.51ms]',
    '',
    'tests/explain_command.test.ts:',
    '(fail) explainCommand > a 400,000-character command is explained fast and stays high risk [954.40ms]',
    '  AssertionError: expect(received).toBeLessThan()',
    '  ',
    '  Expected: < 100',
    '  Received: 149.99154500000031',
    '(pass) explainCommand > rm -rf rates high after 70 earlier git status commands [1.97ms]',
    '',
    ' 739 pass',
    ' 1 fail',
    'Ran 740 tests across 95 files. [34.33s]',
    '',
].join('\n');
