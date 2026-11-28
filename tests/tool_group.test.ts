/**
 * Tool group surface: buildTreeInput by hand (feed matches, the fallback for
 * a call the feed lacks, a subagent under its spawning call), the rows at 80,
 * 110, 144 and 200 columns by display width, then the site mounted through
 * the kit with a feed in state.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import type { AgentFacts, ToolCall } from '../src/adapter/state';
import { displayWidth } from '../src/render/width';
import { buildTreeInput, resolveCalls } from '../src/surfaces/tool_group';
import type { GroupView } from '../src/surfaces/tool_group';
import { toolTreeRows } from '../src/surfaces/tool_tree';

const WIDTHS = [80, 110, 144, 200];

function makeCall(over: Partial<ToolCall>): ToolCall {
    return {
        id: 'a',
        at: 1000,
        turn: 1,
        agentId: null,
        tool: 'Read',
        target: 'src/cache.ts',
        result: '120 lines',
        durationMs: 40,
        status: 'ok',
        error: null,
        sinceTurnMs: 2000,
        fingerprint: 'a',
        ...over,
    };
}

const SCOUT: AgentFacts = {
    id: 'agent-1',
    spawnId: 'spawn',
    name: 'review:code-scout',
    type: 'explore',
    model: 'claude-haiku-4-5',
    startedAt: 1000,
    endedAt: null,
    currentTool: null,
    currentTarget: null,
};

const FEED = [
    makeCall({ id: 'a' }),
    makeCall({
        id: 'b',
        tool: 'Bash',
        target: 'bun test cache',
        status: 'failed',
        result: 'exit 1',
        error: 'expected 180 to equal 3612\nsecond line',
        sinceTurnMs: 3000,
        durationMs: 2100,
    }),
    makeCall({
        id: 'c',
        tool: 'Grep',
        target: '"refresh("',
        status: 'running',
        durationMs: null,
        sinceTurnMs: 6000,
    }),
    makeCall({
        id: 'spawn',
        tool: 'Agent',
        target: 'find callers',
        status: 'running',
        durationMs: null,
        sinceTurnMs: 7000,
    }),
    makeCall({
        id: 'inner',
        agentId: 'agent-1',
        tool: 'Glob',
        target: 'src/**/*.ts',
        result: '48 files',
    }),
];

function viewOf(calls: readonly ToolCall[], now = 4000): GroupView {
    return {
        calls,
        feed: FEED,
        agents: [SCOUT],
        glyphs: 'unicode',
        frame: 0,
        now,
    };
}

function rowTexts(rows: ReadonlyArray<ReadonlyArray<{ text: string }>>) {
    return rows.map((cells) => cells.map((cell) => cell.text).join(''));
}

describe('buildTreeInput', () => {
    test('carries target, result, duration and error from the feed', () => {
        const input = buildTreeInput(viewOf(FEED.slice(0, 2)));
        expect(input.calls[1]).toMatchObject({
            tool: 'Bash',
            target: 'bun test cache',
            state: 'failed',
            result: 'exit 1',
            durationMs: 2100,
            error: 'expected 180 to equal 3612\nsecond line',
        });
    });

    test('a running call counts its elapsed time from the clock', () => {
        const input = buildTreeInput(viewOf([FEED[2] ?? makeCall({})], 4500));
        expect(input.calls[0]?.elapsedMs).toBe(3500);
    });

    test('the span runs from the first start to the last end', () => {
        const input = buildTreeInput(viewOf(FEED.slice(0, 2)));
        expect(input.fromMs).toBe(2000);
        expect(input.toMs).toBe(5100);
    });

    test('no timing in state leaves the span empty', () => {
        const bare = makeCall({ sinceTurnMs: null });
        const input = buildTreeInput(viewOf([bare]));
        expect(input.fromMs).toBeNull();
        expect(input.toMs).toBeNull();
    });

    test('a subagent hangs under the call that spawned it', () => {
        const input = buildTreeInput(viewOf([FEED[3] ?? makeCall({})]));
        const agent = input.calls[0]?.agent;
        expect(agent?.name).toBe('review:code-scout');
        expect(agent?.calls.map((call) => call.tool)).toEqual(['Glob']);
    });

    test('an Agent call with no recorded agent has no subtree', () => {
        const orphan = makeCall({ id: 'none', tool: 'Agent' });
        const input = buildTreeInput(viewOf([orphan]));
        expect(input.calls[0]?.agent).toBeNull();
    });
});

describe('resolveCalls', () => {
    test('a call the feed lacks shows only its mark', () => {
        const props = {
            calls: [
                {
                    // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
                    tool_use_id: 'zz',
                    tool: 'Edit',
                    isRunning: false,
                    isErrored: true,
                },
            ],
            isExpanded: false,
        };
        const [call] = resolveCalls(props, FEED);
        expect(call).toMatchObject({
            tool: 'Edit',
            target: '',
            result: '',
            durationMs: null,
            status: 'failed',
        });
    });
});

describe('tree rows from a group', () => {
    for (const width of WIDTHS) {
        test(`every line is ${String(width)} columns wide`, () => {
            const rows = toolTreeRows(buildTreeInput(viewOf(FEED)), width);
            const sizes = rowTexts(rows).map((line) => displayWidth(line));
            expect(sizes.every((size) => size === width)).toBe(true);
        });
    }

    test('draws a rail per call under the box top', () => {
        const rows = rowTexts(
            toolTreeRows(buildTreeInput(viewOf(FEED.slice(0, 3))), 110),
        );
        for (const tool of ['Read', 'Bash', 'Grep']) {
            const line = rows.find((entry) => entry.includes(tool));
            expect(line).toMatch(/[├╰]─ /);
        }
        expect(rows[0]).toContain('3 calls');
    });

    test('an empty group draws nothing', () => {
        expect(toolTreeRows(buildTreeInput(viewOf([])), 110)).toEqual([]);
    });
});

function stubState(on: On): void {
    mock.clock(on);
    on('state.get', (_api, e) => {
        const { key } = e as unknown as { key: string };
        const value = key.includes('agents')
            ? [SCOUT]
            : { feed: FEED, fingerprints: {}, loop: null };
        return { value: { value, version: 1 } };
    });
}

async function mountRun($: Engine, on: On, columns: number) {
    stubState(on);
    return $.ui.mount({
        plugin: 'hudmaxx',
        surface: 'terminal',
        component: 'ToolGroup',
        requestId: `width-${String(columns)}`,
        props: {
            calls: FEED.map((call) => ({
                // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
                tool_use_id: call.id,
                tool: call.tool,
                input: {},
                isRunning: call.status === 'running',
                isErrored: call.status === 'failed',
                isInterrupted: false,
            })),
            isActive: true,
            isExpanded: false,
        },
        viewport: { columns, rows: 20 },
    });
}

describe('registerToolGroup', () => {
    for (const columns of WIDTHS) {
        test(`mounts the boxed tree at ${String(columns)} columns`, async ($, on) => {
            const m = await mountRun($, on, columns);
            expect(
                await m.find({ type: 'Text', text: 'bun test cache' }),
            ).toBeDefined();
            await m.drawn();
            await m.unmount();
        });
    }
});
