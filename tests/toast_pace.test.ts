/**
 * Pace toast: a usage window running above the configured ratio raises one
 * toast, staying high does not announce again, and a drop followed by a new
 * rise announces anew. The core runs against the in-memory state; one wiring
 * test goes through the kit, which answers $.state only inside hooks, so it
 * stubs the state calls.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import type { Pace } from '../src/signals/pace';
import { parseConfig } from '../src/signals/config';
import { announcePaceWith, paceToast } from '../src/surfaces/toasts';
import type { ToastDeps } from '../src/surfaces/toasts';
import { createFakeState } from './support/fake_state';

const HOUR_MS = 3_600_000;
const NOW = 1_000_000_000_000;

interface StateWrite {
    key: string;
    value: unknown;
}

interface Seen {
    percent: number;
    toasts: string[];
    held: Map<string, unknown>;
}

function stubEngine(on: On): Seen {
    const seen: Seen = { percent: 0, toasts: [], held: new Map() };
    mock.clock(on, { now: NOW });
    mock.store(on, {});
    on('vcs.detect', (_api, e) => {
        const { path } = e as unknown as { path: string };
        return {
            vcs: 'git',
            root: path,
            mainRoot: path,
            revision: '1',
            branch: null,
            defaultBranch: null,
            remote: null,
        };
    });
    on('process.run', () => ({
        value: {
            exitCode: 0,
            stdout: '',
            stderr: '',
            isStdoutTruncated: false,
            isStderrTruncated: false,
        },
    }));
    on('turn.complete', () => ({ text: '' }));
    on('state.get', (_api, e) => {
        const key = (e as unknown as StateWrite).key;
        return { value: { value: seen.held.get(key), version: 1 } };
    });
    on('state.set', (_api, e) => {
        const write = e as unknown as StateWrite;
        seen.held.set(write.key, write.value);
        return { value: { isSet: true, version: 1 } };
    });
    on('ui.toast', (_api, e) => {
        seen.toasts.push((e as unknown as { text: string }).text);
        return { value: undefined };
    });
    return seen;
}

function setUsage(seen: Seen, percentUsed: number): void {
    seen.percent = percentUsed;
}

function answerUsage(on: On, seen: Seen): void {
    on('session.usage', () => ({
        value: {
            startedAt: 0,
            context: { tokens: 10, window: 100, percent: 10 },
            rateLimits: [
                {
                    kind: 'seven_day',
                    percentUsed: seen.percent,
                    resetsAt: new Date(NOW + 84 * HOUR_MS).toISOString(),
                },
            ],
            cost: { usd: 1 },
        },
    }));
}

async function complete($: Engine): Promise<void> {
    await $.turn.complete({
        answer: '',
        durationMs: 1,
        isAborted: false,
        turnId: 't1',
        reason: 'answer',
    });
}

function createToastDeps(now: number): {
    deps: ToastDeps;
    toasts: string[];
} {
    const toasts: string[] = [];
    const deps: ToastDeps = {
        state: createFakeState(),
        ui: { toast: (text) => void toasts.push(text) },
        clock: { now: () => Promise.resolve(now) },
    };
    return { deps, toasts };
}

async function setLimit(deps: ToastDeps, percentUsed: number): Promise<void> {
    await deps.state.measure.update((measure) => ({
        ...measure,
        limits: [
            {
                kind: 'seven_day',
                percentUsed,
                resetsAt: NOW + 84 * HOUR_MS,
            },
        ],
    }));
}

describe('announcePaceWith', () => {
    test('announces a rise once and again after a drop', async () => {
        const { deps, toasts } = createToastDeps(NOW);
        const config = parseConfig({});
        await setLimit(deps, 20);
        await announcePaceWith(deps, config);
        expect(toasts).toHaveLength(0);
        await setLimit(deps, 90);
        await announcePaceWith(deps, config);
        expect(toasts).toHaveLength(1);
        expect(toasts[0]).toContain('7d: usage pace 1.8x');
        await announcePaceWith(deps, config);
        expect(toasts).toHaveLength(1);
        await setLimit(deps, 20);
        await announcePaceWith(deps, config);
        await setLimit(deps, 90);
        await announcePaceWith(deps, config);
        expect(toasts).toHaveLength(2);
    });
});

describe('toastPace', () => {
    test('formats the pace', () => {
        const pace: Pace = {
            ratio: 2,
            percentUsed: 100,
            percentElapsed: 50,
            msToReset: HOUR_MS,
        };
        expect(paceToast(pace)).toBe('usage pace 2.0x (100% used)');
    });

    test('a turn complete raises the pace toast once', async ($, on) => {
        const seen = stubEngine(on);
        answerUsage(on, seen);
        setUsage(seen, 20);
        await complete($);
        expect(seen.toasts).toHaveLength(0);
        setUsage(seen, 90);
        await complete($);
        expect(seen.toasts).toHaveLength(1);
        expect(seen.toasts[0]).toContain('7d: usage pace 1.8x');
        await complete($);
        expect(seen.toasts).toHaveLength(1);
        setUsage(seen, 20);
        await complete($);
        setUsage(seen, 90);
        await complete($);
        expect(seen.toasts).toHaveLength(2);
    });
});
