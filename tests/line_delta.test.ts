/**
 * Line delta: Edit counts its new text as added and its old text as removed,
 * Write counts its content as added, anything else counts nothing; a
 * successful call grows the measure state, a failed call leaves it alone.
 */
import type { MeasureState } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';
import type { On } from 'claude-code';

import { lineDelta } from '../src/signals/line_delta';

const THREE_LINES = 3;
const TWO_LINES = 2;
const OLD_KEY = 'old_string';
const NEW_KEY = 'new_string';
const PATH_KEY = 'file_path';

function stubMeasure(on: On): { latest: () => MeasureState | null } {
    let latest: MeasureState | null = null;
    const held = new Map<string, unknown>();
    on('turn.start', (_api, e) => ({ turnId: e.turnId }));
    on('clock.now', () => ({ value: 1 }));
    on('state.get', (_api, e) => {
        const key = (e as unknown as { key: string }).key;
        return { value: { value: held.get(key), version: 1 } };
    });
    on('state.set', (_api, e) => {
        const write = e as unknown as { key: string; value: unknown };
        held.set(write.key, write.value);
        if (write.key === 'measure') {
            latest = write.value as MeasureState;
        }
        return { value: { isSet: true, version: 1 } };
    });
    return { latest: () => latest };
}

describe('lineDelta', () => {
    test('counts an edit, a write, and nothing else', () => {
        expect(
            lineDelta('Edit', { [OLD_KEY]: 'a\nb\n', [NEW_KEY]: 'x\ny\nz' }),
        ).toEqual({ added: THREE_LINES, removed: TWO_LINES });
        expect(lineDelta('Write', { content: 'a\nb\n' })).toEqual({
            added: TWO_LINES,
            removed: 0,
        });
        expect(lineDelta('Bash', { command: 'ls' })).toEqual({
            added: 0,
            removed: 0,
        });
        expect(lineDelta('Edit', null)).toEqual({ added: 0, removed: 0 });
        expect(lineDelta('Write', { content: 5 })).toEqual({
            added: 0,
            removed: 0,
        });
    });

    test('a successful edit and write grow the measure', async ($, on) => {
        const seen = stubMeasure(on);
        on('tool.call', () => ({ result: 'ok' }));
        await $.tool.call({
            tool: 'Edit',
            [PATH_KEY]: 'f',
            [OLD_KEY]: 'a',
            [NEW_KEY]: 'x\ny',
        });
        await $.tool.call({
            tool: 'Write',
            [PATH_KEY]: 'f',
            content: 'a\nb\nc',
        });
        expect(seen.latest()?.linesAdded).toBe(TWO_LINES + THREE_LINES);
        expect(seen.latest()?.linesRemoved).toBe(1);
    });

    test('a failed write adds nothing', async ($, on) => {
        const seen = stubMeasure(on);
        on('tool.call', () => ({ isError: true, result: null, text: 'no' }));
        await $.tool.call({ tool: 'Write', [PATH_KEY]: 'f', content: 'a\nb' });
        expect(seen.latest()?.linesAdded ?? 0).toBe(0);
    });
});
