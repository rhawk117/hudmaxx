/**
 * Guard: a failing piece of work resolves null with one debug line, and a
 * failing log call never escapes. The API object is a recording stand-in.
 */
import type { EngineInterface } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import { guarded } from '../src/adapter/guard';

type UiHost = Pick<EngineInterface, 'ui'>;

function createHost(
    lines: string[],
    options: { isLogBroken: boolean },
): UiHost {
    const ui = {
        log: (text: string, logOptions: { to: string }) => {
            if (options.isLogBroken) {
                throw new Error('log failed');
            }
            lines.push(`${logOptions.to}:${text}`);
        },
    };
    // NOTE:: the stand-in implements only the one ui member the guard calls.
    return { ui } as unknown as UiHost;
}

describe('guarded', () => {
    test('resolves the value of work that succeeds', async () => {
        const lines: string[] = [];
        const got = await guarded(
            createHost(lines, { isLogBroken: false }),
            'fine',
            () => Promise.resolve(7),
        );
        expect(got).toBe(7);
        expect(lines).toEqual([]);
    });

    test('logs the collector and message when work throws', async () => {
        const lines: string[] = [];
        const got = await guarded(
            createHost(lines, { isLogBroken: false }),
            'boom',
            () => Promise.reject(new Error('bad')),
        );
        expect(got).toBeNull();
        expect(lines).toEqual(['debug:hudmaxx boom: bad']);
    });

    test('resolves null even when the log call fails', async () => {
        const got = await guarded(
            createHost([], { isLogBroken: true }),
            'boom',
            () => Promise.reject(new Error('bad')),
        );
        expect(got).toBeNull();
    });
});
