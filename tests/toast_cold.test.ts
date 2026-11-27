/**
 * Cold-cache toast: 30 seconds before the cache goes cold one toast is raised
 * while no turn runs, none while a turn runs, and none again on later ticks.
 * The warning window follows the cacheColdToastSeconds option.
 * State reads and toasts are captured by stubs; the clock is mocked.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

import { shouldWarnCold } from '../src/surfaces/toasts';
import { TICK_MS } from '../src/signals/ticker';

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

describe('toastCold', () => {
    test('one toast 30 seconds before cold while idle', async ($, on) => {
        const seen = stubCold(on, { isRunning: false, warnMs: WARN_MS });
        await $.classic.SessionStart({ source: 'startup' });
        await seen.clock.advance(CROSS_TICKS * TICK_MS);
        expect(seen.toasts).toHaveLength(1);
        expect(seen.toasts[0]).toContain('cache goes cold in 30s');
        await seen.clock.advance(TICK_MS);
        await seen.clock.advance(TICK_MS);
        expect(seen.toasts).toHaveLength(1);
    });

    const sixty = { options: { cacheColdToastSeconds: 60 } };

    test(
        'option 60 raises the toast 60 seconds before cold',
        sixty,
        async ($, on) => {
            const seen = stubCold(on, { isRunning: false, warnMs: OPTION_MS });
            await $.classic.SessionStart({ source: 'startup' });
            await seen.clock.advance(CROSS_TICKS * TICK_MS);
            expect(seen.toasts).toHaveLength(1);
            expect(seen.toasts[0]).toContain('cache goes cold in 60s');
        },
    );

    test('default does not raise the toast at 60 seconds', async ($, on) => {
        const seen = stubCold(on, { isRunning: false, warnMs: OPTION_MS });
        await $.classic.SessionStart({ source: 'startup' });
        await seen.clock.advance(CROSS_TICKS * TICK_MS);
        expect(seen.toasts).toHaveLength(0);
    });

    test('no toast while a turn is running', async ($, on) => {
        const seen = stubCold(on, { isRunning: true, warnMs: WARN_MS });
        await $.classic.SessionStart({ source: 'startup' });
        await seen.clock.advance(CROSS_TICKS * TICK_MS);
        expect(seen.toasts).toHaveLength(0);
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
