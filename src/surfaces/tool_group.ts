/**
 * Tool group surface: draws each folded tool group as one colored summary
 * line, with a glyph and count per tool, the total, the failed and running
 * counts and a pointer to the tools pane. Calls in the group are matched to
 * the feed in state by tool_use_id; a call the feed does not hold is
 * summarized from the group's own props.
 */
import type { EngineInterface, On } from 'claude-code';

import { createState } from '../adapter/state';
import type { HudState as State, ToolCall } from '../adapter/state';
import { createUi } from '../adapter/ui';
import type { Ui } from '../adapter/ui';
import { toolGlyph } from '../palette/glyphs';
import type { GlyphSet } from '../palette/glyphs';
import { resolveTheme } from '../palette/themes';
import type { Cell } from '../render/layout';
import type { HudConfig } from '../signals/config';
import { toolTotals } from '../signals/tool_stats';

const SEPARATOR = '  ';
const POINTER = 'feed in tools pane';

const PRIORITY = {
    total: 6,
    pointer: 1,
    failed: 5,
    running: 4,
    tool: 3,
} as const;

export interface GroupSummary {
    tools: Array<{ tool: string; count: number }>;
    total: number;
    failed: number;
    running: number;
}

interface GroupDeps {
    state: State;
    ui: Ui;
}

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

function createDeps($: EngineInterface): GroupDeps {
    return { state: createState($), ui: createUi($) };
}

export function summarizeGroup(calls: readonly ToolCall[]): GroupSummary {
    const counts = new Map<string, number>();
    for (const call of calls) {
        counts.set(call.tool, (counts.get(call.tool) ?? 0) + 1);
    }
    const tools = [...counts].map(([tool, count]) => ({ tool, count }));
    return { tools, ...toolTotals(calls) };
}

export function groupCells(summary: GroupSummary, glyphs: GlyphSet): Cell[] {
    const cells: Cell[] = summary.tools.map(({ tool, count }) => {
        const look = toolGlyph(tool, glyphs);
        return {
            text: `${look.glyph} ${String(count)}`,
            priority: PRIORITY.tool,
            role: look.role,
        };
    });
    cells.push({
        text: `${String(summary.total)} total`,
        priority: PRIORITY.total,
        role: 'text',
    });
    if (summary.failed > 0) {
        cells.push({
            text: `${String(summary.failed)} failed`,
            priority: PRIORITY.failed,
            role: 'bad',
        });
    }
    if (summary.running > 0) {
        cells.push({
            text: `${String(summary.running)} running`,
            priority: PRIORITY.running,
            role: 'warn',
        });
    }
    cells.push({ text: POINTER, priority: PRIORITY.pointer, role: 'dim' });
    return cells;
}

function statusOf(call: GroupProps['calls'][number]): ToolCall['status'] {
    if (call.isRunning) {
        return 'running';
    }
    return call.isErrored ? 'failed' : 'ok';
}

function resolveCalls(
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
            fingerprint: '',
        };
    });
}

export function registerToolGroup(on: On, config: HudConfig): void {
    on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
        if (e.props.isExpanded) {
            return next(e);
        }
        const { state, ui } = createDeps($);
        const { feed } = await state.tools.get();
        const summary = summarizeGroup(resolveCalls(e.props, feed));
        const theme = resolveTheme(config.theme);
        const cells = groupCells(summary, config.glyphs);
        const spans = cells.map((cell, index) => ({
            text: (index > 0 ? SEPARATOR : '') + cell.text,
            color: theme.colors[cell.role],
        }));
        return ui.line(e, spans);
    });
}
