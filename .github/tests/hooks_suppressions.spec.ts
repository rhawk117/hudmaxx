import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import {
    EXIT_CODE,
    repositoryPath,
    runScript,
} from './support/script_harness.ts';

const HOOK_PATH = repositoryPath('.claude', 'hooks', 'suppressions.sh');
const SUPPRESSION = '// eslint-disable-next-line no-console';

let projectDirectory = '';

before(() => {
    projectDirectory = mkdtempSync(join(tmpdir(), 'suppressions-spec-'));
});

after(() => {
    rmSync(projectDirectory, { recursive: true });
});

function runHook(payload: object) {
    return runScript({
        scriptPath: HOOK_PATH,
        stdin: JSON.stringify(payload),
        env: { CLAUDE_PROJECT_DIR: projectDirectory },
        extraPathDirectories: [],
    });
}

function edit(filePath: string, oldString: string, newString: string) {
    return {
        tool_name: 'Edit',
        tool_input: {
            file_path: filePath,
            old_string: oldString,
            new_string: newString,
        },
    };
}

function write(filePath: string, content: string) {
    return { tool_name: 'Write', tool_input: { file_path: filePath, content } };
}

function askedDecision(stdout: string): unknown {
    const parsed = JSON.parse(stdout) as {
        hookSpecificOutput: { permissionDecision: unknown };
    };
    return parsed.hookSpecificOutput.permissionDecision;
}

describe('suppressions.sh', () => {
    test('asks when an Edit adds a suppression', () => {
        const source = join(projectDirectory, 'a.ts');

        const result = runHook(
            edit(source, 'log(x);', `${SUPPRESSION}\nlog(x);`),
        );

        assert.equal(result.exitCode, EXIT_CODE.success);
        assert.equal(askedDecision(result.stdout), 'ask');
    });

    test('asks when a Write adds a suppression to a new file', () => {
        const source = join(projectDirectory, 'new.ts');

        const result = runHook(write(source, `${SUPPRESSION}\nlog(x);`));

        assert.equal(askedDecision(result.stdout), 'ask');
    });

    test('stays silent when an Edit keeps an existing suppression', () => {
        const source = join(projectDirectory, 'a.ts');

        const result = runHook(
            edit(source, `${SUPPRESSION}\nlog(x);`, `${SUPPRESSION}\nlog(y);`),
        );

        assert.deepEqual(
            { exitCode: result.exitCode, stdout: result.stdout },
            { exitCode: EXIT_CODE.success, stdout: '' },
        );
    });

    test('stays silent when an Edit moves a suppression', () => {
        const source = join(projectDirectory, 'a.ts');

        const result = runHook(
            edit(
                source,
                `${SUPPRESSION}\nlog(x);\nrun();`,
                `log(x);\nrun();\n${SUPPRESSION}`,
            ),
        );

        assert.equal(result.stdout, '');
    });

    test('stays silent for a path outside the project', () => {
        const result = runHook(write('/elsewhere/a.ts', SUPPRESSION));

        assert.equal(result.stdout, '');
    });

    test('stays silent for an unsupported extension', () => {
        const result = runHook(
            write(join(projectDirectory, 'a.txt'), SUPPRESSION),
        );

        assert.equal(result.stdout, '');
    });
});
