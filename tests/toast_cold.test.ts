/**
 * Cold-cache toast: 30 seconds before the cache goes cold one toast is raised
 * while no turn runs, none while a turn runs, and none again on later ticks.
 * The warning window follows the cacheColdToastSeconds option.
 * The core runs against the in-memory state; one wiring test goes through the
 * kit, which answers $.state only inside hooks, so it stubs the state calls.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

import { parseConfig } from '../src/signals/config';
import { TICK_MS } from '../src/signals/ticker';
import { announceCacheColdWith, shouldWarnCold } from '../src/surfaces/toasts';
import type { ToastDeps } from '../src/surfaces/toasts';
import { createFakeState } from './support/fake_state';

const START = 1_000_000;
const TTL_MS = 300_000;
const WARN_MS = 30_000;
const OPTION_MS = 60_000;
const CROSS_TICKS = 3;

interface StateEvent {
    key: string;
    value: unknown;
}

function stubCold(
    on: On,
    options: { isRunning: boolean; warnMs: number },
): { clock: ReturnType<typeof mock.clock>; toasts: string[] } {
    const toasts: string[] = [];
    const clock = mock.clock(on, { now: START });
    const requestAt = START - (TTL_MS - options.warnMs) + CROSS_TICKS * TICK_MS;
    const sample = {
        at: requestAt,
        agentId: null,
        cacheRead: 5000,
        cacheWrite5m: 100,
        cacheWrite1h: 0,
    };
    const held = new Map<string, unknown>([
        ['turn', { isRunning: options.isRunning }],
        ['step', { lastRequestAt: requestAt, model: null, requests: [sample] }],
    ]);
    on('classic.SessionStart', () => ({}));
    on('session.version', () => ({ value: { version: '1' } }));
    on('session.model', () => ({ value: 'm' }));
    on('state.get', (_api, e) => {
        const key = (e as unknown as StateEvent).key;
        return { value: { value: held.get(key), version: 1 } };
    });
    on('state.set', (_api, e) => {
        const write = e as unknown as StateEvent;
        held.set(write.key, write.value);
        return { value: { isSet: true, version: 1 } };
    });
    on('ui.toast', (_api, e) => {
        toasts.push((e as unknown as { text: string }).text);
        return { value: undefined };
    });
    return { clock, toasts };
}

async function coreCold(options: {
    isRunning: boolean;
    warnMs: number;
    warnSeconds: number;
}): Promise<{ toasts: string[]; run: () => Promise<void> }> {
    const toasts: string[] = [];
    const state = createFakeState();
    const requestAt = START - (TTL_MS - options.warnMs);
    await state.turn.update((turn) => ({
        ...turn,
        isRunning: options.isRunning,
    }));
    await state.step.update((step) => ({
        ...step,
        lastRequestAt: requestAt,
        requests: [
            {
                at: requestAt,
                agentId: null,
                model: null,
                apiMs: 0,
                input: 0,
                output: 0,
                cacheRead: 5000,
                cacheWrite5m: 100,
                cacheWrite1h: 0,
            },
        ],
    }));
    const deps: ToastDeps = {
        state,
        ui: { toast: (text) => void toasts.push(text) },
        clock: { now: () => Promise.resolve(START) },
    };
    const config = parseConfig({ cacheColdToastSeconds: options.warnSeconds });
    return { toasts, run: () => announceCacheColdWith(deps, config) };
}

describe('announceCacheColdWith', () => {
    test('one toast 30 seconds before cold, none on a repeat', async () => {
        const seen = await coreCold({
            isRunning: false,
            warnMs: WARN_MS,
            warnSeconds: 30,
        });
        await seen.run();
        await seen.run();
        expect(seen.toasts).toHaveLength(1);
        expect(seen.toasts[0]).toContain('cache goes cold in 30s');
    });

    test('option 60 raises the toast 60 seconds before cold', async () => {
        const seen = await coreCold({
            isRunning: false,
            warnMs: OPTION_MS,
            warnSeconds: 60,
        });
        await seen.run();
        expect(seen.toasts[0]).toContain('cache goes cold in 60s');
    });

    test('default window does not raise the toast at 60 seconds', async () => {
        const seen = await coreCold({
            isRunning: false,
            warnMs: OPTION_MS,
            warnSeconds: 30,
        });
        await seen.run();
        expect(seen.toasts).toHaveLength(0);
    });

    test('no toast while a turn is running', async () => {
        const seen = await coreCold({
            isRunning: true,
            warnMs: WARN_MS,
            warnSeconds: 30,
        });
        await seen.run();
        expect(seen.toasts).toHaveLength(0);
    });
});

describe('toastCold wiring', () => {
    test('the ticker raises one toast 30 seconds before cold', async ($, on) => {
        const seen = stubCold(on, { isRunning: false, warnMs: WARN_MS });
        await $.classic.SessionStart({ source: 'startup' });
        await seen.clock.advance(CROSS_TICKS * TICK_MS);
        expect(seen.toasts).toHaveLength(1);
        expect(seen.toasts[0]).toContain('cache goes cold in 30s');
        await seen.clock.advance(TICK_MS);
        await seen.clock.advance(TICK_MS);
        expect(seen.toasts).toHaveLength(1);
    });
});

describe('shouldWarnCold', () => {
    const base = {
        msLeft: 30_000,
        isTurnRunning: false,
        warnedFor: null,
        lastRequestAt: 1,
        warnSeconds: 30,
    };

    test('warns inside the window only once per cache period', () => {
        expect(shouldWarnCold(base)).toBe(true);
        expect(shouldWarnCold({ ...base, warnedFor: 1 })).toBe(false);
        expect(shouldWarnCold({ ...base, msLeft: 30_001 })).toBe(false);
        expect(shouldWarnCold({ ...base, msLeft: 0 })).toBe(false);
        expect(shouldWarnCold({ ...base, msLeft: null })).toBe(false);
        expect(shouldWarnCold({ ...base, isTurnRunning: true })).toBe(false);
    });
});
