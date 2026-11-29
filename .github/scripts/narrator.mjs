import process from 'node:process';

const failedJobResults = new Set([
    'failure',
    'cancelled',
    'timed_out',
    'action_required',
]);

const jobResultIcons = new Map([
    ['success', ':heavy_check_mark:'],
    ['failure', ':x:'],
    ['cancelled', ':no_entry:'],
    ['skipped', ':fast_forward:'],
    ['timed_out', ':warning:'],
    ['in_progress', ':hourglass:'],
    ['queued', ':hourglass:'],
]);

const statusLines = {
    empty: ':warning: No jobs found',
    pending: ':hourglass: Workflow in progress',
    failed: ':warning: One or more jobs failed',
    completed: ':heavy_check_mark: Reported jobs completed without failures',
};

const MILLISECONDS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const SHORT_SHA_LENGTH = 7;
const PAGE_SIZE = 100;

/**
 * The REST API names its parameters in snake_case; callers here use camelCase.
 * @param {Record<string, number>} params
 */
const restParams = (params) =>
    Object.fromEntries(
        Object.entries(params).map(([key, value]) => [
            key.replaceAll(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`),
            value,
        ]),
    );

/**
 * @typedef {object} Step
 * @property {string} name
 * @property {string | null} [conclusion]
 */

/**
 * @typedef {object} Job
 * @property {string} name
 * @property {string} status
 * @property {string | null} [conclusion]
 * @property {string | null} [started_at]
 * @property {string | null} [completed_at]
 * @property {string | null} [runner_name]
 * @property {string | null} [html_url]
 * @property {Step[]} [steps]
 */

/**
 * @typedef {object} Settings
 * @property {string} title
 * @property {string} delimiter
 * @property {string} jobName
 * @property {string | undefined} branch
 * @property {number} runAttempt
 */

/**
 * @typedef {object} Context
 * @property {{ owner: string, repo: string }} repo
 * @property {string} serverUrl
 * @property {string} sha
 * @property {string} workflow
 * @property {number} runNumber
 * @property {number} runId
 * @property {string} actor
 * @property {string} eventName
 * @property {{
 *   pull_request?: { number: number, head: { sha: string, repo?: { full_name?: string } | null } },
 * }} payload
 */

/**
 * @typedef {object} Github
 * @property {(route: unknown, params: object) => Promise<any[]>} paginate
 * @property {{
 *   actions: { listJobsForWorkflowRunAttempt: unknown },
 *   issues: {
 *     listComments: unknown,
 *     updateComment: (params: object) => Promise<unknown>,
 *     createComment: (params: object) => Promise<unknown>,
 *   },
 * }} rest
 */

/**
 * @typedef {object} Core
 * @property {(message: string) => void} info
 * @property {(message: string) => void} setFailed
 * @property {{ addRaw: (text: string, addEOL?: boolean) => { write: () => Promise<unknown> } }} summary
 */

/** @param {NodeJS.ProcessEnv} env @returns {Settings} */
const readSettings = (env) => {
    const headRef = env.GITHUB_HEAD_REF;
    return {
        title: env.NARRATOR_TITLE ?? 'CI Results',
        delimiter: env.NARRATOR_DELIMITER ?? '<!-- workflow-narrator:ci -->',
        jobName: env.NARRATOR_JOB_NAME ?? 'Workflow Narrator',
        branch: [headRef, env.GITHUB_REF_NAME].find(Boolean),
        runAttempt: Number(env.GITHUB_RUN_ATTEMPT),
    };
};

/** @param {Job} job */
const jobResult = (job) => job.conclusion ?? job.status;

/** @param {Job} job */
const formatDuration = (job) => {
    const started = job.started_at;
    const completed = job.completed_at;
    if (!started || !completed) {
        return 'n/a';
    }

    const seconds = Math.round(
        (Date.parse(completed) - Date.parse(started)) / MILLISECONDS_PER_SECOND,
    );
    return `${String(Math.floor(seconds / SECONDS_PER_MINUTE))}m ${String(seconds % SECONDS_PER_MINUTE)}s`;
};

/** @param {Job} job */
const formatJobRow = (job) => {
    const result = jobResult(job);
    const icon = jobResultIcons.get(result) ?? ':grey_question:';
    const title = result.charAt(0).toUpperCase() + result.slice(1);

    return `| ${job.name.replaceAll('|', '\\|')} | ${icon} ${title} | ${formatDuration(job)} | ${job.runner_name ?? 'n/a'} | [View Job](${job.html_url ?? ''}) |`;
};

/** @param {Job} job */
const formatFailedSteps = (job) =>
    (job.steps ?? [])
        .filter((step) => step.conclusion === 'failure')
        .map(
            (step) =>
                `- **${job.name}:** ${step.name} ([logs](${job.html_url ?? ''}))`,
        );

/** @param {Job[]} jobs */
const summarizeResults = (jobs) => {
    /** @type {Map<string, number>} */
    const resultCounts = new Map();
    for (const job of jobs) {
        const result = jobResult(job);
        resultCounts.set(result, (resultCounts.get(result) ?? 0) + 1);
    }

    return [...resultCounts]
        .map(([result, count]) => `${String(count)} ${result}`)
        .join(' · ');
};

/** @param {Job[]} jobs @returns {keyof typeof statusLines} */
const narrationStatus = (jobs) => {
    if (jobs.length === 0) {
        return 'empty';
    }
    if (
        jobs.some(
            (job) => job.conclusion && failedJobResults.has(job.conclusion),
        )
    ) {
        return 'failed';
    }
    if (jobs.some((job) => job.status !== 'completed')) {
        return 'pending';
    }
    return 'completed';
};

/** @param {Context} context @param {Settings} settings */
const generateInitialSummary = (context, settings) => {
    const repositoryUrl = `${context.serverUrl}/${context.repo.owner}/${context.repo.repo}`;
    const commit = context.payload.pull_request?.head.sha ?? context.sha;

    return [
        settings.delimiter,
        `## ${settings.title}`,
        '',
        `**${context.workflow}** · [Run #${String(context.runNumber)}](${repositoryUrl}/actions/runs/${String(context.runId)}) · Attempt ${String(settings.runAttempt)}`,
        '',
        `**Branch:** \`${settings.branch ?? ''}\``,
        `**Commit:** [\`${commit.slice(0, SHORT_SHA_LENGTH)}\`](${repositoryUrl}/commit/${commit})`,
        `**Triggered by:** @${context.actor} via \`${context.eventName}\``,
        '',
        '### Job Summary',
        '',
        '| Job | Result | Duration | Runner | Logs |',
        '| --- | --- | --- | --- | --- |',
    ];
};

/** @param {Job[]} jobHistory @param {Context} context @param {Settings} settings */
const narrateJobHistory = (jobHistory, context, settings) => {
    const jobs = jobHistory.filter((job) => job.name !== settings.jobName);
    const failedSteps = jobs.flatMap((job) => formatFailedSteps(job));
    const failedStepSection = failedSteps.length
        ? ['', '### Failed Steps', '', ...failedSteps]
        : [];

    return [
        ...generateInitialSummary(context, settings),
        ...jobs.map((job) => formatJobRow(job)),
        '',
        `**${String(jobs.length)} jobs:** ${summarizeResults(jobs) || 'none'}`,
        ...failedStepSection,
        '',
        statusLines[narrationStatus(jobs)],
    ].join('\n');
};

/**
 * @param {{ github: Github, context: Context, body: string, issueNumber: number, delimiter: string }} options
 */
const upsertNarratorComment = async ({
    github,
    context,
    body,
    issueNumber,
    delimiter,
}) => {
    /** @type {{ id: number, body?: string | null, user?: { login?: string } | null }[]} */
    const comments = await github.paginate(github.rest.issues.listComments, {
        ...context.repo,
        ...restParams({ issueNumber, perPage: PAGE_SIZE }),
    });

    const existingComment = comments.find(
        (comment) =>
            comment.user?.login === 'github-actions[bot]' &&
            comment.body?.includes(delimiter),
    );

    if (existingComment) {
        await github.rest.issues.updateComment({
            ...context.repo,
            ...restParams({ commentId: existingComment.id }),
            body,
        });
        return;
    }

    await github.rest.issues.createComment({
        ...context.repo,
        ...restParams({ issueNumber }),
        body,
    });
};

/** @param {{ github: Github, context: Context, core: Core }} octokit @param {Settings} settings */
const jobNarrator = async ({ github, context, core }, settings) => {
    /** @type {Job[]} */
    const jobHistory = await github.paginate(
        github.rest.actions.listJobsForWorkflowRunAttempt,
        {
            ...context.repo,
            ...restParams({
                runId: context.runId,
                attemptNumber: settings.runAttempt,
                perPage: PAGE_SIZE,
            }),
        },
    );
    const narration = narrateJobHistory(jobHistory, context, settings);

    await core.summary.addRaw(narration, true).write();

    const pullRequest = context.payload.pull_request;
    if (context.eventName !== 'pull_request' || !pullRequest) {
        return;
    }

    const repository = `${context.repo.owner}/${context.repo.repo}`;
    if (pullRequest.head.repo?.full_name !== repository) {
        core.info('Skipping comment for fork pull request.');
        return;
    }

    await upsertNarratorComment({
        github,
        context,
        body: narration,
        issueNumber: pullRequest.number,
        delimiter: settings.delimiter,
    });
};

/** @param {{ github: Github, context: Context, core: Core }} octokit */
export const narrate = async ({ github, context, core }) => {
    try {
        await jobNarrator({ github, context, core }, readSettings(process.env));
    } catch (error) {
        core.setFailed(
            `Failed to generate workflow narration: ${String(error)}`,
        );
    }
};
