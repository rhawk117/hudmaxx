/**
 * Reload: a session start marked clear, resume or fork reads the persisted
 * keys of the picked scope back into state, so the turn number and the request
 * count on status line row 2 survive. A start marked startup reloads nothing.
 * The kit answers $.state only inside hooks, so state is a stub of its calls.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { LATEST_KEY, pickScope, snapshotKey } from '../src/signals/persist';

const SCOPE = 'abc';
const COLUMNS = 160;

interface StateEvent {
    key: string;
    value: unknown;
}

function seed(): Record<string, unknown> {
    return {
        [LATEST_KEY]: { scope: SCOPE, at: 1 },
        [snapshotKey(SCOPE, 'turn')]: { ...defaults.turn, number: 7 },
        [snapshotKey(SCOPE, 'step')]: { ...defaults.step, requestCount: 12 },
        [snapshotKey(SCOPE, 'replies')]: 'not an array',
    };
}

function stubState(on: On): Map<string, unknown> {
    const values = new Map<string, unknown>();
    mock.clock(on);
    mock.store(on, seed());
    on('classic.SessionStart', () => ({}));
    on('session.version', () => ({ value: { version: '1' } }));
    on('session.model', () => ({ value: 'm' }));
    on('state.get', (_api, e) => {
        const { key } = e as unknown as StateEvent;
        return { value: { value: values.get(key), version: 1 } };
    });
    on('state.set', (_api, e) => {
        const event = e as unknown as StateEvent;
        values.set(event.key, event.value);
        return { value: { isSet: true, version: 1 } };
    });
    return values;
}

async function hasRequestCell($: Engine, text: string): Promise<boolean> {
    const m = await $.ui.mount({
        plugin: 'hudmaxx',
        surface: 'terminal',
        component: 'StatusLine',
        requestId: 'site:status-line',
        props: {
            text: null,
            isManaged: false,
            isWorking: false,
            maxRows: 5,
            columns: COLUMNS,
        },
        viewport: { columns: COLUMNS, rows: 40 },
    });
    const found = Boolean(m.find({ type: 'Text', text }));
    await m.keepsBeneath();
    await m.unmount();
    return found;
}

describe('reloadSnapshot', () => {
    test('clear restores the turn number and the request count', async ($, on) => {
        const values = stubState(on);
        await $.classic.SessionStart({ source: 'clear' });
        expect(values.get('turn')).toMatchObject({ number: 7 });
        expect(values.has('replies')).toBe(false);
        expect(await hasRequestCell($, '12 req')).toBe(true);
    });

    test('startup keeps the defaults', async ($, on) => {
        const values = stubState(on);
        await $.classic.SessionStart({ source: 'startup' });
        expect(values.has('turn')).toBe(false);
        expect(await hasRequestCell($, '0 req')).toBe(true);
    });
});

describe('pickScope', () => {
    test('prefers the own scope, else a well-formed pointer, else null', () => {
        expect(pickScope('own', true, { scope: 'x' })).toBe('own');
        expect(pickScope('own', false, { scope: 'x' })).toBe('x');
        expect(pickScope('own', false, { scope: 3 })).toBeNull();
        expect(pickScope('own', false, null)).toBeNull();
    });
});
