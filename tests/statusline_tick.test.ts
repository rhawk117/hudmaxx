/**
 * Status line tick: after a session start and a request that wrote the cache,
 * a status line drawn five mocked seconds later shows less cache time left.
 * The kit does not redraw a mounted status line on a state write, so the test
 * mounts again after advancing the clock.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';

const COLUMNS = 120;
const START = 1_800_000_000_000;
const FIVE_SECONDS = 5000;

const REQUEST = {
    input: 100,
    cacheRead: 0,
    cacheWrite5m: 40_000,
    cacheWrite1h: 0,
    output: 50,
    model: 'claude-sonnet-4-6',
    apiMs: 100,
    agentId: null,
    at: START,
};

function stubState(on: On): ReturnType<typeof mock.clock> {
    const clock = mock.clock(on, { now: START });
    const held = new Map<string, unknown>([
        ['step', { ...defaults.step, requests: [REQUEST] }],
    ]);
    on('classic.SessionStart', () => ({}));
    on('session.version', () => ({ value: { version: '1' } }));
    on('session.model', () => ({ value: 'claude-sonnet-4-6' }));
    on('state.get', (_api, e) => {
        const key = (e as unknown as { key: string }).key;
        return { value: { value: held.get(key), version: 1 } };
    });
    on('state.set', (_api, e) => {
        const write = e as unknown as { key: string; value: unknown };
        held.set(write.key, write.value);
        return { value: { isSet: true, version: 1 } };
    });
    return clock;
}

describe('status line tick', () => {
    test('cache time left shrinks five seconds later', async ($, on) => {
        const clock = stubState(on);
        const props = {
            text: null,
            isManaged: false,
            isWorking: false,
            maxRows: 5,
            columns: COLUMNS,
        };
        const options = {
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'StatusLine',
            requestId: 'site:status-line',
            props,
            viewport: { columns: COLUMNS, rows: 40 },
        } as const;
        await $.classic.SessionStart({ source: 'startup' });
        const first = await $.ui.mount(options);
        expect(
            await first.find({ type: 'Text', text: 'cache 5m00s left' }),
        ).toBeDefined();
        expect(await first.keepsBeneath()).toBe(false);
        await first.unmount();
        await clock.advance(FIVE_SECONDS);
        const later = await $.ui.mount(options);
        expect(
            await later.find({ type: 'Text', text: 'cache 4m55s left' }),
        ).toBeDefined();
        expect(await later.keepsBeneath()).toBe(false);
        await later.unmount();
    });
});
