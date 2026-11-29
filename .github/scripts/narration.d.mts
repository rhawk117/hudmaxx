export interface Step {
    name: string;
    conclusion?: string | null;
}

export interface Job {
    name: string;
    status: string;
    conclusion?: string | null;
    started_at?: string | null;
    completed_at?: string | null;
    runner_name?: string | null;
    html_url?: string | null;
    steps?: Step[];
}

export interface Settings {
    title: string;
    delimiter: string;
    jobName: string;
    branch: string | undefined;
    runAttempt: number;
}

export interface PullRequest {
    number: number;
    head: { sha: string; repo?: { full_name?: string } | null };
}

export interface Context {
    repo: { owner: string; repo: string };
    serverUrl: string;
    sha: string;
    workflow: string;
    runNumber: number;
    runId: number;
    actor: string;
    eventName: string;
    payload: { pull_request?: PullRequest };
}

export interface Github {
    paginate: (route: unknown, params: object) => Promise<unknown[]>;
    rest: {
        actions: { listJobsForWorkflowRunAttempt: unknown };
        issues: {
            listComments: unknown;
            updateComment: (params: object) => Promise<unknown>;
            createComment: (params: object) => Promise<unknown>;
        };
    };
}

export interface Core {
    info: (message: string) => void;
    setFailed: (message: string) => void;
    summary: {
        addRaw: (
            text: string,
            addEOL: true,
        ) => { write: () => Promise<unknown> };
    };
}

export function narrateJobHistory(
    jobHistory: Job[],
    context: Context,
    settings: Settings,
): string;

export function upsertNarratorComment(options: {
    github: Github;
    context: Context;
    body: string;
    issueNumber: number;
    delimiter: string;
}): Promise<void>;

export function shouldComment(
    context: Context,
    core: Core,
): PullRequest | undefined;

export function jobNarrator(
    octokit: { github: Github; context: Context; core: Core },
    settings: Settings,
): Promise<void>;

export const statusLines: {
    empty: string;
    pending: string;
    failed: string;
    completed: string;
};

export function formatJobRow(job: Job): string;

export function narrationStatus(
    jobs: Job[],
): 'empty' | 'pending' | 'failed' | 'completed';
