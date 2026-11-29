/**
 * Hub turn: the turn.complete hook saves the turn's snapshot before the slow
 * steps, so a slow git status and two Mermaid blocks the built-in renderer
 * cannot draw never keep that turn out of the store. Every git call carries
 * a timeout of at most two seconds and the git calls of one turn share a
 * four second deadline. Each stubbed command advances the fake clock by the
 * smaller of its set duration and the timeout it was given, the way the
 * engine ends a command at its timeout.
 */
import type { On, TurnCompleteInput } from 'claude-code';
import type { MockClock } from 'claude-code/testing';
import { describe, expect, mock, test } from 'claude-code/testing';

import { snapshotKey, STAMP_KEY } from '../src/signals/persist';

const SESSION_ID = 'sess-a';
const STAMP_STEP = `store:${snapshotKey(SESSION_ID, STAMP_KEY)}`;
const MAX_GIT_TIMEOUT_MS = 2000;
const SLOW_MS = 8000;
const TURN_LIMIT_MS = 8000;
const MMDFLUX = 'mmdflux';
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
    clock: MockClock;
}

function durationOf(argv: readonly string[]): number {
    const isSlowGit = argv[0] === 'git' && argv[1] === 'status';
    return isSlowGit || argv[0] === MMDFLUX ? SLOW_MS : 0;
}

function stubTurn(on: On): Trace {
    const clock = mock.clock(on);
    const trace: Trace = { steps: [], gitTimeouts: [], clock };
    on('store.set', (_api, e) => {
        trace.steps.push(`store:${(e as unknown as StoreWrite).key}`);
        return { value: undefined };
    });
    on('session.id', () => ({ value: SESSION_ID }));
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
    on('process.run', async (_api, e) => {
        const { argv, init } = e as unknown as RunEvent;
        const name = argv[0] ?? 'argv';
        trace.steps.push(`run:${name}`);
        if (name === 'git') {
            trace.gitTimeouts.push(init?.timeoutMs);
        }
        const limit = init?.timeoutMs ?? SLOW_MS;
        await clock.advance(Math.min(durationOf(argv), limit));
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
        const saved = trace.steps.indexOf(STAMP_STEP);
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

    test('ends a turn with an 8 s git status and two unrenderable diagrams within 8 s', async ($, on) => {
        const trace = stubTurn(on);
        await $.turn.start({ text: 'hi', turnId: 't1' });
        const startedAt = trace.clock.now();
        await $.turn.complete(COMPLETE);
        await trace.clock.settle();
        expect(trace.clock.now() - startedAt).toBeLessThanOrEqual(
            TURN_LIMIT_MS,
        );
        expect(trace.steps).toContain(STAMP_STEP);
    });
});
