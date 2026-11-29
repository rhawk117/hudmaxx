/**
 * The PR comment narrator: job table, status lines and comment upsert.
 */
import { describe, expect, test } from 'claude-code/testing';

import {
    jobNarrator,
    narrateJobHistory,
    shouldComment,
    upsertNarratorComment,
} from '../.github/scripts/narration.mjs';

const PULL_REQUEST = 'pull_request';
const FULL_NAME = 'full_name';
const HTML_URL = 'html_url';
const ISSUE_NUMBER = 'issue_number';
const COMMENT_ID = 'comment_id';
const BOT = 'github-actions[bot]';
const DELIMITER = '<!-- narrator-test -->';
const REPO = { owner: 'acme', repo: 'widgets' };

const settings = {
    title: 'CI Results',
    delimiter: DELIMITER,
    jobName: 'Narrator',
    branch: 'feature',
    runAttempt: 1,
};

function job(fields: Record<string, unknown>) {
    return {
        name: 'build',
        status: 'completed',
        conclusion: 'success',
        ...fields,
    };
}

function makeContext(overrides: Record<string, unknown> = {}) {
    return {
        repo: REPO,
        serverUrl: 'https://github.com',
        sha: 'abcdef1234567890',
        workflow: 'CI',
        runNumber: 4,
        runId: 99,
        actor: 'octo',
        eventName: 'pull_request',
        payload: {
            [PULL_REQUEST]: {
                number: 7,
                head: {
                    sha: 'abcdef1234567890',
                    repo: { [FULL_NAME]: 'acme/widgets' },
                },
            },
        },
        ...overrides,
    };
}

function forkContext() {
    return makeContext({
        payload: {
            [PULL_REQUEST]: {
                number: 7,
                head: { sha: 'abc', repo: { [FULL_NAME]: 'someone/widgets' } },
            },
        },
    });
}

interface Calls {
    created: object[];
    updated: object[];
    infos: string[];
    summaries: string[];
}

function makeFakes(jobs: unknown[], comments: unknown[]) {
    const calls: Calls = { created: [], updated: [], infos: [], summaries: [] };
    const github = {
        paginate: (route: unknown) =>
            Promise.resolve(route === 'jobs' ? jobs : comments),
        rest: {
            actions: { listJobsForWorkflowRunAttempt: 'jobs' },
            issues: {
                listComments: 'comments',
                updateComment: (params: object) => {
                    calls.updated.push(params);
                    return Promise.resolve();
                },
                createComment: (params: object) => {
                    calls.created.push(params);
                    return Promise.resolve();
                },
            },
        },
    };
    const core = {
        info: (message: string) => calls.infos.push(message),
        setFailed: () => undefined,
        summary: {
            addRaw: (text: string) => {
                calls.summaries.push(text);
                return { write: () => Promise.resolve() };
            },
        },
    };
    return { github, core, calls };
}

describe('narrateJobHistory', () => {
    test('leaves the narrator job out of the table and the count', () => {
        const text = narrateJobHistory(
            [job({ name: 'Narrator' }), job({ name: 'build' })],
            makeContext(),
            settings,
        );

        expect(text).toContain('**1 jobs:** 1 success');
        expect(text).not.toContain('| Narrator |');
    });

    test('lists failed steps under their own heading', () => {
        const failing = job({
            name: 'lint',
            conclusion: 'failure',
            [HTML_URL]: 'https://x/job',
            steps: [
                { name: 'checkout', conclusion: 'success' },
                { name: 'run lint', conclusion: 'failure' },
            ],
        });

        const text = narrateJobHistory([failing], makeContext(), settings);

        expect(text).toContain(
            '### Failed Steps\n\n- **lint:** run lint ([logs](https://x/job))',
        );
    });

    test('omits the failed steps heading when no step failed', () => {
        const text = narrateJobHistory([job({})], makeContext(), settings);

        expect(text).not.toContain('Failed Steps');
    });

    test('escapes pipes in job names', () => {
        const text = narrateJobHistory(
            [job({ name: 'a|b' })],
            makeContext(),
            settings,
        );

        expect(text).toContain('| a\\|b |');
    });

    const statusCases = [
        { name: 'empty', jobs: [], line: ':warning: No jobs found' },
        {
            name: 'pending',
            jobs: [job({ status: 'in_progress', conclusion: null })],
            line: ':hourglass: Workflow in progress',
        },
        {
            name: 'failed',
            jobs: [job({ conclusion: 'failure' })],
            line: ':warning: One or more jobs failed',
        },
        {
            name: 'completed',
            jobs: [job({})],
            line: ':heavy_check_mark: Reported jobs completed without failures',
        },
    ];
    for (const { name, jobs, line } of statusCases) {
        test(`ends with the ${name} status line`, () => {
            const text = narrateJobHistory(jobs, makeContext(), settings);

            expect(text.endsWith(line)).toBe(true);
        });
    }
});

describe('shouldComment', () => {
    test('returns the pull request for a same-repository pull request', () => {
        const { core } = makeFakes([], []);

        expect(shouldComment(makeContext(), core)?.number).toBe(7);
    });

    test('returns undefined for another event', () => {
        const { core } = makeFakes([], []);

        expect(shouldComment(makeContext({ eventName: 'push' }), core)).toBe(
            undefined,
        );
    });

    test('skips a fork pull request and says so', () => {
        const { core, calls } = makeFakes([], []);

        expect(shouldComment(forkContext(), core)).toBe(undefined);
        expect(calls.infos).toEqual([
            'Skipping comment for fork pull request.',
        ]);
    });
});

describe('upsertNarratorComment', () => {
    function upsert(comments: unknown[]) {
        const { github, calls } = makeFakes([], comments);
        return upsertNarratorComment({
            github,
            context: makeContext(),
            body: 'narration',
            issueNumber: 7,
            delimiter: DELIMITER,
        }).then(() => calls);
    }

    test('creates a comment when none carries the delimiter', async () => {
        const calls = await upsert([
            { id: 1, body: 'hello', user: { login: BOT } },
        ]);

        expect(calls.created).toEqual([
            { ...REPO, [ISSUE_NUMBER]: 7, body: 'narration' },
        ]);
        expect(calls.updated).toEqual([]);
    });

    test('ignores a delimiter comment written by someone else', async () => {
        const calls = await upsert([
            { id: 1, body: DELIMITER, user: { login: 'human' } },
        ]);

        expect(calls.created.length).toBe(1);
    });

    test('updates the bot comment that carries the delimiter', async () => {
        const calls = await upsert([
            { id: 1, body: 'hello', user: { login: BOT } },
            { id: 2, body: `${DELIMITER} old`, user: { login: BOT } },
        ]);

        expect(calls.updated).toEqual([
            { ...REPO, [COMMENT_ID]: 2, body: 'narration' },
        ]);
        expect(calls.created).toEqual([]);
    });
});

describe('jobNarrator', () => {
    test('writes the summary and creates a comment for a pull request', async () => {
        const { github, core, calls } = makeFakes([job({})], []);

        await jobNarrator({ github, context: makeContext(), core }, settings);

        expect(calls.summaries.length).toBe(1);
        expect(calls.created.length).toBe(1);
    });

    test('writes the summary but no comment for a fork pull request', async () => {
        const { github, core, calls } = makeFakes([job({})], []);

        await jobNarrator({ github, context: forkContext(), core }, settings);

        expect(calls.summaries.length).toBe(1);
        expect(calls.created.length + calls.updated.length).toBe(0);
    });
});
