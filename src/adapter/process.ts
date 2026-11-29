/**
 * Process adapter: runs a command through the host and reports its exit code
 * and standard output, or null when the command cannot be started.
 */
import type { EngineInterface } from 'claude-code';

export interface ProcessResult {
    code: number;
    stdout: string;
}

export interface ProcessInit {
    cwd?: string;
    env?: Readonly<Record<string, string>>;
    stdin?: string;
    timeoutMs?: number;
}

export interface Processes {
    run: (
        command: string,
        args: readonly string[],
        init?: ProcessInit,
    ) => Promise<ProcessResult | null>;
}

export function createProcesses(
    $: Pick<EngineInterface, 'process'>,
): Processes {
    async function run(
        command: string,
        args: readonly string[],
        init?: ProcessInit,
    ): Promise<ProcessResult | null> {
        try {
            const result = await $.process.run([command, ...args], init);
            return { code: result.exitCode, stdout: result.stdout };
        } catch {
            return null;
        }
    }

    return { run };
}
