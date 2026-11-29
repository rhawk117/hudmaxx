/**
 * Reload: a session start marked clear, resume or fork reads the persisted
 * keys of one session back into state, so the turn number and the request
 * count on status line row 2 survive: the event's own session first, else the
 * session this window last ran, else nothing. A start marked startup reloads
 * nothing.
 * The kit answers $.state only inside hooks, so state is a stub of its calls.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { snapshotKey } from '../src/signals/persist';

const SCOPE = 'abc';
const OTHER = 'xyz';
const COLUMNS = 160;

type StartInput = Parameters<Engine['classic']['SessionStart']>[0];

function startEvent(
    source: 'resume' | 'clear' | 'fork',
    id: string,
): StartInput {
    const event: StartInput = {
        source,
        // eslint-disable-next-line @typescript-eslint/naming-convention -- session_id is the engine's field name
        session_id: id,
    };
    return event;
}

interface StateEvent {
    key: string;
    value: unknown;
}

const OPEN_PANE = { tab: 'cache', isOpen: true, isPlaced: true };

function seed(): Record<string, unknown> {
    return {
        [snapshotKey(SCOPE, 'turn')]: { ...defaults.turn, number: 7 },
        [snapshotKey(SCOPE, 'step')]: { ...defaults.step, requestCount: 12 },
        [snapshotKey(SCOPE, 'replies')]: 'not an array',
        [snapshotKey(SCOPE, 'pane')]: OPEN_PANE,
        [snapshotKey(OTHER, 'turn')]: { ...defaults.turn, number: 40 },
        [snapshotKey(OTHER, 'step')]: { ...defaults.step, requestCount: 99 },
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
        await $.classic.SessionStart(startEvent('resume', SCOPE));
        values.delete('turn');
        values.delete('step');
        await $.classic.SessionStart(startEvent('clear', 'new'));
        expect(values.get('turn')).toMatchObject({ number: 7 });
        expect(values.has('replies')).toBe(false);
        expect(await hasRequestCell($, '12 req')).toBe(true);
    });

    test('clear and fork leave the pane as the user left it, resume closes it', async ($, on) => {
        const values = stubState(on);
        await $.classic.SessionStart(startEvent('resume', SCOPE));
        await $.classic.SessionStart(startEvent('clear', 'b'));
        expect(values.get('pane')).toEqual(OPEN_PANE);
        await $.classic.SessionStart(startEvent('fork', 'c'));
        expect(values.get('pane')).toEqual(OPEN_PANE);
        await $.classic.SessionStart(startEvent('resume', SCOPE));
        expect(values.get('pane')).toEqual({
            ...OPEN_PANE,
            isOpen: false,
            isPlaced: null,
        });
    });

    test('resume restores that session and never the other one', async ($, on) => {
        const values = stubState(on);
        await $.classic.SessionStart(startEvent('resume', SCOPE));
        expect(values.get('turn')).toMatchObject({ number: 7 });
        expect(values.get('step')).toMatchObject({ requestCount: 12 });
        expect(await hasRequestCell($, '12 req')).toBe(true);
    });

    test('a start with no snapshot of its own and no earlier session loads nothing', async ($, on) => {
        const values = stubState(on);
        await $.classic.SessionStart(startEvent('fork', 'fresh'));
        expect(values.has('turn')).toBe(false);
        expect(await hasRequestCell($, '0 req')).toBe(true);
    });

    test('startup keeps the defaults', async ($, on) => {
        const values = stubState(on);
        await $.classic.SessionStart({ source: 'startup' });
        expect(values.has('turn')).toBe(false);
        expect(await hasRequestCell($, '0 req')).toBe(true);
    });
});
