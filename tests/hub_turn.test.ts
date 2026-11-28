/**
 * Hub turn: the turn.complete hook saves the turn's snapshot before the slow
 * steps, so a slow git status and two Mermaid blocks the built-in renderer
 * cannot draw never keep that turn out of the store. Every git call carries
 * a timeout of at most two seconds. The slow command is stubbed to fail at
 * its timeout, the way the engine ends it, instead of waiting out eight
 * seconds.
 */
import type { On, TurnCompleteInput } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

import { LATEST_KEY } from '../src/signals/persist';

const MAX_GIT_TIMEOUT_MS = 2000;
const BAD = 'not a diagram';
const FENCE = '```';
const ANSWER = [BAD, `${BAD} two`]
    .map((source) => `${FENCE}mermaid\n${source}\n${FENCE}`)
    .join('\n\n');

const COMPLETE: TurnCompleteInput = {
    answer: ANSWER,
    durationMs: 1,
    isAborted: false,
    turnId: 't1',
    reason: 'answer',
};

interface StoreWrite {
    key: string;
}

interface RunEvent {
    argv: readonly string[];
    init?: { timeoutMs?: number };
}

interface Trace {
    steps: string[];
    gitTimeouts: Array<number | undefined>;
}

function stubTurn(on: On): Trace {
    const trace: Trace = { steps: [], gitTimeouts: [] };
    mock.clock(on);
    on('store.set', (_api, e) => {
        trace.steps.push(`store:${(e as unknown as StoreWrite).key}`);
        return { value: undefined };
    });
    on('store.keys', () => ({ value: [] }));
    on('store.delete', () => ({ value: undefined }));
    on('turn.start', (_api, e) => ({ turnId: e.turnId }));
    on('turn.complete', () => ({ text: '' }));
    on('state.get', () => ({ value: { value: undefined, version: 0 } }));
    on('vcs.detect', () => ({
        vcs: 'git',
        root: '/',
        mainRoot: null,
        revision: null,
        branch: 'main',
        defaultBranch: 'main',
        remote: null,
    }));
    on('process.run', (_api, e) => {
        const { argv, init } = e as unknown as RunEvent;
        const name = argv[0] ?? 'argv';
        trace.steps.push(`run:${name}`);
        if (name === 'git') {
            trace.gitTimeouts.push(init?.timeoutMs);
        }
        return {
            value: {
                exitCode: 124,
                stdout: '',
                stderr: '',
                isStdoutTruncated: false,
                isStderrTruncated: false,
            },
        };
    });
    return trace;
}

describe('hub turn', () => {
    test('saves the snapshot before any subprocess runs', async ($, on) => {
        const trace = stubTurn(on);
        await $.turn.start({ text: 'hi', turnId: 't1' });
        await $.turn.complete(COMPLETE);
        const saved = trace.steps.indexOf(`store:${LATEST_KEY}`);
        const firstRun = trace.steps.findIndex((step) =>
            step.startsWith('run:'),
        );
        expect(saved).toBeGreaterThanOrEqual(0);
        expect(firstRun).toBeGreaterThan(saved);
    });

    test('gives every git call a timeout of at most two seconds', async ($, on) => {
        const trace = stubTurn(on);
        await $.turn.start({ text: 'hi', turnId: 't1' });
        await $.turn.complete(COMPLETE);
        expect(trace.gitTimeouts.length).toBeGreaterThan(0);
        for (const timeoutMs of trace.gitTimeouts) {
            expect(timeoutMs).toBeDefined();
            expect(timeoutMs ?? Infinity).toBeLessThanOrEqual(
                MAX_GIT_TIMEOUT_MS,
            );
        }
    });
});
