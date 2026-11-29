import process from 'node:process';

import { jobNarrator } from './narration.mjs';

/** @import { Context, Core, Github, Settings } from './narration.mjs' */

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
