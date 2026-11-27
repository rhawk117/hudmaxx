/**
 * Primary activity label.
 */
import { describe, expect, test } from 'claude-code/testing';

import type { ToolCall } from '../src/adapter/state';
import { primaryActivity } from '../src/signals/activity';

function call(overrides: Partial<ToolCall>): ToolCall {
    return {
        id: 'c1',
        at: 1,
        turn: 1,
        agentId: null,
        tool: 'Read',
        target: '/a.ts',
        result: '',
        durationMs: null,
        status: 'running',
        error: null,
        fingerprint: '',
        ...overrides,
    };
}

describe('primaryActivity', () => {
    test('phases without a running tool', () => {
        expect(primaryActivity('idle', [])).toEqual({
            kind: 'idle',
            label: 'idle',
        });
        expect(primaryActivity('thinking', []).label).toBe('thinking');
        expect(primaryActivity('writing', []).label).toBe('writing');
    });

    test('the running tool wins and shows its target', () => {
        const feed = [
            call({ id: 'a', at: 1, tool: 'Read', target: '/old.ts' }),
            call({ id: 'b', at: 2, tool: 'Edit', target: '/new.ts' }),
        ];
        expect(primaryActivity('tool', feed)).toEqual({
            kind: 'tool',
            label: 'Edit /new.ts',
        });
    });

    test('finished and sub-agent calls are ignored', () => {
        const feed = [call({ status: 'ok' }), call({ agentId: 'sub', at: 5 })];
        expect(primaryActivity('thinking', feed).kind).toBe('thinking');
    });

    test('an empty target leaves the tool name alone', () => {
        const feed = [call({ tool: 'Task', target: '' })];
        expect(primaryActivity('tool', feed).label).toBe('Task');
    });

    test('a tool phase with no running call in the feed reads working', () => {
        expect(primaryActivity('tool', [])).toEqual({
            kind: 'tool',
            label: 'working',
        });
        expect(primaryActivity('tool', [call({ status: 'ok' })]).label).toBe(
            'working',
        );
    });
});
