import { spawnSync } from 'node:child_process';
import { chmodSync, writeFileSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const EXECUTABLE_MODE = 0o755;

export const EXIT_CODE = {
    success: 0,
    failure: 1,
} as const;

export interface ScriptRun {
    readonly scriptPath: string;
    readonly stdin: string;
    readonly env: ReadonlyMap<string, string>;
    readonly extraPathDirectories: readonly string[];
}

export interface ScriptResult {
    readonly exitCode: number;
    readonly stdout: string;
    readonly stderr: string;
}

const REPOSITORY_ROOT = resolve(fileURLToPath(import.meta.url), '../../../..');

export function repositoryPath(...segments: readonly string[]): string {
    return join(REPOSITORY_ROOT, ...segments);
}

export function runScript(run: ScriptRun): ScriptResult {
    const inheritedPath = process.env.PATH ?? '';
    const path = [...run.extraPathDirectories, inheritedPath].join(delimiter);
    const result = spawnSync('bash', [run.scriptPath], {
        input: run.stdin,
        encoding: 'utf8',
        env: Object.fromEntries([
            ...Object.entries(process.env),
            ...run.env,
            ['PATH', path],
        ]),
    });
    return {
        exitCode: result.status ?? EXIT_CODE.failure,
        stdout: result.stdout,
        stderr: result.stderr,
    };
}

/** Writes an executable named `name` into `directory` that appends one line per argument, then a `--` line, for each call to the returned log file. */
export function createFakeExecutable(directory: string, name: string): string {
    const logPath = join(directory, `${name}.log`);
    const body = `#!/usr/bin/env bash\nprintf '%s\\n' "$@" '--' >> '${logPath}'\n`;
    const executablePath = join(directory, name);
    writeFileSync(executablePath, body);
    chmodSync(executablePath, EXECUTABLE_MODE);
    return logPath;
}
