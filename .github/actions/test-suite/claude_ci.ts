import { appendFileSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { parseClaudeTestOutput } from './claude_test_report.ts';
import type { RecognisedReport } from './claude_test_report.ts';
import { renderSummary } from './summary_markdown.ts';

const LOG_TAIL_LINES = 60;
const ARGV_OFFSET = 2;

interface SummarizeOptions {
    readonly log: string;
    readonly claudeVersion: string;
}

function readOptions(argv: readonly string[]): SummarizeOptions {
    const { values, positionals } = parseArgs({
        args: [...argv],
        allowPositionals: true,
        options: {
            log: { type: 'string' },
            'claude-version': { type: 'string' },
        },
    });
    if (positionals[0] !== 'summarize' || values.log === undefined) {
        throw new Error(
            'usage: claude_ci.ts summarize --log <path> --claude-version <v>',
        );
    }
    return {
        log: values.log,
        claudeVersion: values['claude-version'] ?? 'unknown',
    };
}

function tail(text: string): string {
    return text.split(/\r?\n/).slice(-LOG_TAIL_LINES).join('\n');
}

function renderUnrecognised(text: string): string {
    return `${renderSummary({ kind: 'unrecognised' })}\n\`\`\`text\n${tail(text)}\n\`\`\`\n`;
}

function countsDisagree(report: RecognisedReport): boolean {
    const { totals, reported } = report;
    return (
        totals.pass !== reported.pass ||
        totals.fail !== reported.fail ||
        totals.tests !== reported.tests ||
        totals.files !== reported.files
    );
}

function summarize(options: SummarizeOptions): void {
    const text = readFileSync(options.log, 'utf8');
    const report = parseClaudeTestOutput(text);
    let markdown: string;
    if (report.kind === 'unrecognised') {
        markdown = renderUnrecognised(text);
        console.log(
            `::warning title=Unrecognised test output::claude plugin test output was not recognised (Claude Code ${options.claudeVersion}); showing the log tail`,
        );
    } else {
        markdown = renderSummary(report);
        if (countsDisagree(report)) {
            console.log(
                `::warning title=Test counts disagree::parsed counts differ from the runner's totals line on Claude Code ${options.claudeVersion}; the output format may have changed`,
            );
        }
    }
    const target = process.env.GITHUB_STEP_SUMMARY;
    if (target) {
        appendFileSync(target, markdown);
    } else {
        console.log(markdown);
    }
}

summarize(readOptions(process.argv.slice(ARGV_OFFSET)));
