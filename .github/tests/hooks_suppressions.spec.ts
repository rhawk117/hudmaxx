import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { EXIT_CODE, repositoryPath, runScript } from './support/script_harness';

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
        env: new Map([['CLAUDE_PROJECT_DIR', projectDirectory]]),
        extraPathDirectories: [],
    });
}

function toolPayload(toolName: string, toolInput: ReadonlyMap<string, string>) {
    return {
        ['tool_name']: toolName,
        ['tool_input']: Object.fromEntries(toolInput),
    };
}

function edit(filePath: string, oldString: string, newString: string) {
    return toolPayload(
        'Edit',
        new Map([
            ['file_path', filePath],
            ['old_string', oldString],
            ['new_string', newString],
        ]),
    );
}

function write(filePath: string, content: string) {
    return toolPayload(
        'Write',
        new Map([
            ['file_path', filePath],
            ['content', content],
        ]),
    );
}

function askedDecision(stdout: string): unknown {
    const parsed: unknown = JSON.parse(stdout);
    if (
        typeof parsed !== 'object' ||
        parsed === null ||
        !('hookSpecificOutput' in parsed)
    ) {
        return undefined;
    }
    const output = parsed.hookSpecificOutput;
    if (
        typeof output !== 'object' ||
        output === null ||
        !('permissionDecision' in output)
    ) {
        return undefined;
    }
    return output.permissionDecision;
}

void describe('suppressions.sh', () => {
    void test('asks when an Edit adds a suppression', () => {
        const source = join(projectDirectory, 'a.ts');

        const result = runHook(
            edit(source, 'log(x);', `${SUPPRESSION}\nlog(x);`),
        );

        assert.equal(result.exitCode, EXIT_CODE.success);
        assert.equal(askedDecision(result.stdout), 'ask');
    });

    void test('asks when a Write adds a suppression to a new file', () => {
        const source = join(projectDirectory, 'new.ts');

        const result = runHook(write(source, `${SUPPRESSION}\nlog(x);`));

        assert.equal(askedDecision(result.stdout), 'ask');
    });

    void test('stays silent when an Edit keeps an existing suppression', () => {
        const source = join(projectDirectory, 'a.ts');

        const result = runHook(
            edit(source, `${SUPPRESSION}\nlog(x);`, `${SUPPRESSION}\nlog(y);`),
        );

        assert.deepEqual(
            { exitCode: result.exitCode, stdout: result.stdout },
            { exitCode: EXIT_CODE.success, stdout: '' },
        );
    });

    void test('stays silent when an Edit moves a suppression', () => {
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

    void test('stays silent for a path outside the project', () => {
        const result = runHook(write('/elsewhere/a.ts', SUPPRESSION));

        assert.equal(result.stdout, '');
    });

    void test('stays silent for a parent reference out of the project', () => {
        const result = runHook(
            write(`${projectDirectory}/../outside.ts`, SUPPRESSION),
        );

        assert.equal(result.stdout, '');
    });

    void test('stays silent for an unsupported extension', () => {
        const result = runHook(
            write(join(projectDirectory, 'a.txt'), SUPPRESSION),
        );

        assert.equal(result.stdout, '');
    });
});
