/**
 * Skill burst frame: loadFrameOf counts animation frames from the recorded
 * start of the Skill call to the clock, and gives null for other tools or a
 * call missing from the feed.
 */
import type { ToolCall } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import type { Clock } from '../src/adapter/clock';
import { FRAME_MS } from '../src/signals/animate';
import { loadFrameOf } from '../src/surfaces/tool_use';
import type { ViewArgs } from '../src/surfaces/tool_use';
import { createFakeState } from './support/fake_state';

const CALL_ID = 'skill-1';
const START = 10_000;
const FRAMES = 3;

function clockAt(now: number): Clock {
    return {
        now: () => Promise.resolve(now),
        every: () => () => undefined,
        after: () => () => undefined,
    };
}

function skillCall(): ToolCall {
    return {
        id: CALL_ID,
        at: START,
        turn: 1,
        agentId: null,
        tool: 'Skill',
        target: 'review',
        result: '',
        sinceTurnMs: null,
        durationMs: null,
        status: 'running',
        error: null,
        fingerprint: 'Skill:review',
    };
}

async function argsFor(tool: string, now: number): Promise<ViewArgs> {
    const state = createFakeState();
    await state.tools.update((tools) => ({ ...tools, feed: [skillCall()] }));
    return {
        state,
        clock: clockAt(now),
        props: { tool, isRunning: true } as unknown as ViewArgs['props'],
        spawnId: CALL_ID,
        glyphs: 'unicode',
    };
}

describe('loadFrameOf', () => {
    test('counts frames since the Skill call began', async () => {
        const args = await argsFor('Skill', START + FRAMES * FRAME_MS);
        expect(await loadFrameOf(args)).toBe(FRAMES);
    });

    test('never counts below zero', async () => {
        const args = await argsFor('Skill', START - FRAME_MS);
        expect(await loadFrameOf(args)).toBe(0);
    });

    test('gives null for a tool other than Skill', async () => {
        const args = await argsFor('Bash', START + FRAME_MS);
        expect(await loadFrameOf(args)).toBeNull();
    });

    test('gives null when the call is not in the feed', async () => {
        const args = await argsFor('Skill', START);
        expect(await loadFrameOf({ ...args, spawnId: 'other' })).toBeNull();
    });
});
