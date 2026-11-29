/**
 * Tool group surface: draws each folded tool group as the boxed tree from
 * tool_tree. The group's own calls are matched to the feed in state by
 * tool_use_id for targets, durations and result summaries; a subagent's calls
 * hang under the call that spawned it, matched by the agent's spawn id. The
 * expanded view stays the engine's, and the pending permission box still
 * draws under the run.
 */
import type { On, RenderElement, ResolveInput } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';
import type { AgentCall, AgentFacts, ToolCall } from '../adapter/state';
import type { ColoredSpan, Ui } from '../adapter/ui';
import type { GlyphSet } from '../palette/glyphs';
import { resolveTheme } from '../palette/themes';
import type { Theme } from '../palette/themes';
import { paintCells } from '../render/paint';
import type { HudConfig } from '../signals/config';
import { pendingBox } from './tool_pending';
import { toolTreeRows } from './tool_tree';
import type { ToolTreeInput, TreeAgent, TreeCall } from './tool_tree';
import { TOOL } from '../signals/tool_names';

const FALLBACK_COLUMNS = 80;

interface GroupProps {
    calls: ReadonlyArray<{
        // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
        tool_use_id?: string;
        tool: string;
        isRunning: boolean;
        isErrored: boolean;
    }>;
    isExpanded: boolean;
}

/** What the tree is built from: the group's calls and what state knows. */
export interface GroupView {
    calls: readonly ToolCall[];
    feed: readonly ToolCall[];
    agents: readonly AgentFacts[];
    glyphs: GlyphSet;
    frame: number;
    now: number;
}

function statusOf(call: GroupProps['calls'][number]): ToolCall['status'] {
    if (call.isRunning) {
        return 'running';
    }
    return call.isErrored ? 'failed' : 'ok';
}

/** Each group call as the feed holds it, or as the group's props describe it. */
export function resolveCalls(
    props: GroupProps,
    feed: readonly ToolCall[],
): ToolCall[] {
    return props.calls.map((call) => {
        const found = feed.find((entry) => entry.id === call.tool_use_id);
        if (found !== undefined) {
            return found;
        }
        return {
            id: call.tool_use_id ?? '',
            at: 0,
            turn: 0,
            agentId: null,
            tool: call.tool,
            target: '',
            result: '',
            durationMs: null,
            status: statusOf(call),
            error: null,
            sinceTurnMs: null,
            fingerprint: '',
        };
    });
}

function elapsedSince(startedAt: number, now: number): number {
    if (startedAt === 0) {
        return 0;
    }
    return Math.max(0, now - startedAt);
}

function recentCall(call: AgentCall, now: number): TreeCall {
    return {
        tool: call.tool,
        target: call.target,
        state: call.state === 'done' ? 'ok' : call.state,
        result: '',
        durationMs: call.durationMs,
        elapsedMs: elapsedSince(call.startedAt, now),
        error: null,
        agent: null,
    };
}

function agentCalls(agent: AgentFacts, view: GroupView): TreeCall[] {
    const own = view.feed.filter((entry) => entry.agentId === agent.id);
    if (own.length > 0) {
        return own.map((entry) => treeCall(entry, view));
    }
    return (agent.recent ?? []).map((entry) => recentCall(entry, view.now));
}

function treeAgent(call: ToolCall, view: GroupView): TreeAgent | null {
    if (call.tool !== TOOL.agent) {
        return null;
    }
    const agent = view.agents.find((entry) => entry.spawnId === call.id);
    if (agent === undefined) {
        return null;
    }
    return {
        name: agent.name,
        type: agent.type,
        model: agent.model ?? '',
        // NOTE:: the state holds no context fill per subagent, so the face
        // shows the model with a neutral mood until one is tracked.
        contextPercent: null,
        description: '',
        calls: agentCalls(agent, view),
    };
}

function treeCall(call: ToolCall, view: GroupView): TreeCall {
    return {
        tool: call.tool,
        target: call.target,
        state: call.status,
        result: call.result,
        durationMs: call.durationMs,
        elapsedMs: elapsedSince(call.at, view.now),
        error: call.error,
        agent: treeAgent(call, view),
    };
}

function spanEnds(calls: readonly ToolCall[]): [number, number] | null {
    const ends: Array<[number, number]> = [];
    for (const call of calls) {
        if (call.sinceTurnMs !== null) {
            ends.push([
                call.sinceTurnMs,
                call.sinceTurnMs + (call.durationMs ?? 0),
            ]);
        }
    }
    if (ends.length === 0) {
        return null;
    }
    return [
        Math.min(...ends.map(([from]) => from)),
        Math.max(...ends.map(([, to]) => to)),
    ];
}

/** Pure: the group's calls and state's facts in, the tree's input out. */
export function buildTreeInput(view: GroupView): ToolTreeInput {
    const ends = spanEnds(view.calls);
    return {
        calls: view.calls.map((call) => treeCall(call, view)),
        glyphs: view.glyphs,
        frame: view.frame,
        fromMs: ends === null ? null : ends[0],
        toMs: ends === null ? null : ends[1],
    };
}

function treeElement(ui: Ui, e: ResolveInput, lines: readonly ColoredSpan[][]) {
    const children = lines.map((spans) => ui.line(e, spans));
    return ui.elements(e).Box({ flexDirection: 'column', children });
}

async function readGroupView(
    deps: Deps,
    props: GroupProps,
    glyphs: GlyphSet,
): Promise<GroupView> {
    const { state, clock } = deps;
    const { feed } = await state.tools.get();
    return {
        calls: resolveCalls(props, feed),
        feed,
        agents: await state.agents.get(),
        glyphs,
        frame: (await state.frame.get()).n,
        now: await clock.now(),
    };
}

interface GroupDraw {
    deps: Deps;
    e: ResolveInput;
    calls: GroupProps['calls'];
    rows: ReturnType<typeof toolTreeRows>;
    theme: Theme;
    columns: number;
    glyphs: GlyphSet;
}

async function groupBox(draw: GroupDraw): Promise<RenderElement> {
    const { deps, e, calls, rows, theme, columns, glyphs } = draw;
    const { state, ui, clock } = deps;
    const paint = rows.map((cells) => paintCells(cells, theme));
    const tree = treeElement(ui, e, paint);
    const box = await pendingBox({
        ui,
        state,
        clock,
        e,
        theme,
        columns,
        calls,
        glyphs,
    });
    if (box === null) {
        return tree;
    }
    return ui.elements(e).Box({
        flexDirection: 'column',
        children: [tree, box],
    });
}

export function registerToolGroup(on: On, config: HudConfig): void {
    on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
        if (e.props.isExpanded) {
            return next(e);
        }
        const deps = createDeps($);
        const { glyphs } = config;
        const view = await readGroupView(deps, e.props, glyphs);
        const theme = resolveTheme(config.theme);
        const columns = e.viewport?.columns ?? FALLBACK_COLUMNS;
        const rows = toolTreeRows(buildTreeInput(view), columns);
        if (rows.length === 0) {
            return next(e);
        }
        const { calls } = e.props;
        return groupBox({ deps, e, calls, rows, theme, columns, glyphs });
    });
}
