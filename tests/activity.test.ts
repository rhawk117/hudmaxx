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
        sinceTurnMs: null,
        fingerprint: '',
        ...overrides,
    };
}

const NONE = { isTurnRunning: false, runningAgents: 0 };

describe('primaryActivity', () => {
    test('phases without a running tool', () => {
        expect(primaryActivity('idle', [], NONE)).toEqual({
            kind: 'idle',
            label: 'idle',
        });
        expect(primaryActivity('thinking', [], NONE).label).toBe('thinking');
        expect(primaryActivity('writing', [], NONE).label).toBe('writing');
    });

    test('the running tool wins and shows its target', () => {
        const feed = [
            call({ id: 'a', at: 1, tool: 'Read', target: '/old.ts' }),
            call({ id: 'b', at: 2, tool: 'Edit', target: '/new.ts' }),
        ];
        expect(primaryActivity('tool', feed, NONE)).toEqual({
            kind: 'tool',
            label: 'Edit /new.ts',
        });
    });

    test('finished and sub-agent calls are ignored', () => {
        const feed = [call({ status: 'ok' }), call({ agentId: 'sub', at: 5 })];
        expect(primaryActivity('thinking', feed, NONE).kind).toBe('thinking');
    });

    test('an empty target leaves the tool name alone', () => {
        const feed = [call({ tool: 'Task', target: '' })];
        expect(primaryActivity('tool', feed, NONE).label).toBe('Task');
    });

    test('a tool phase with no running call in the feed reads working', () => {
        expect(primaryActivity('tool', [], NONE)).toEqual({
            kind: 'tool',
            label: 'working',
        });
        expect(
            primaryActivity('tool', [call({ status: 'ok' })], NONE).label,
        ).toBe('working');
    });

    test('an open turn that is idle waits on running agents', () => {
        const open = { isTurnRunning: true, runningAgents: 1 };
        expect(primaryActivity('idle', [], open)).toEqual({
            kind: 'waiting',
            label: 'waiting on 1 agent',
        });
        const many = { isTurnRunning: true, runningAgents: 3 };
        expect(primaryActivity('idle', [], many).label).toBe(
            'waiting on 3 agents',
        );
    });

    test('no turn or a model phase or a running tool beats waiting', () => {
        const closed = { isTurnRunning: false, runningAgents: 2 };
        expect(primaryActivity('idle', [], closed).kind).toBe('idle');
        const open = { isTurnRunning: true, runningAgents: 2 };
        expect(primaryActivity('thinking', [], open).kind).toBe('thinking');
        expect(primaryActivity('idle', [call({})], open).kind).toBe('tool');
        const none = { isTurnRunning: true, runningAgents: 0 };
        expect(primaryActivity('idle', [], none).kind).toBe('idle');
    });
});
