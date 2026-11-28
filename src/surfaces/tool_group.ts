/**
 * Tool group surface: draws each folded tool group as one colored summary
 * line, with a glyph and count per tool, the total, the failed and running
 * counts and a pointer to the tools pane. Calls in the group are matched to
 * the feed in state by tool_use_id; a call the feed does not hold is
 * summarized from the group's own props.
 */
import type { EngineInterface, On } from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { createState } from '../adapter/state';
import type { HudState as State, ToolCall } from '../adapter/state';
import { createUi } from '../adapter/ui';
import type { Ui } from '../adapter/ui';
import { MARKS, toolGlyph } from '../palette/glyphs';
import type { GlyphSet } from '../palette/glyphs';
import { resolveTheme } from '../palette/themes';
import { fitRow } from '../render/groups';
import type { Group } from '../render/groups';
import type { Cell } from '../render/layout';
import type { HudConfig } from '../signals/config';
import { toolTotals } from '../signals/tool_stats';
import { pendingBox } from './tool_use';

const CELL_GAP = ' ';
const GROUP_SEPARATOR = `  ${MARKS.dot}  `;
const COUNT_SEPARATOR = ` ${MARKS.dot} `;
const POINTER = `full feed in the tools pane ${MARKS.behind}`;
const FALLBACK_COLUMNS = 80;
// The fit measures groups three columns apart; the row draws them five apart.
const GROUP_SLACK = 4;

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
    clock: Clock;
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
    return {
        state: createState($),
        ui: createUi($),
        clock: createClock($),
    };
}

export function summarizeGroup(calls: readonly ToolCall[]): GroupSummary {
    const counts = new Map<string, number>();
    for (const call of calls) {
        counts.set(call.tool, (counts.get(call.tool) ?? 0) + 1);
    }
    const tools = [...counts].map(([tool, count]) => ({ tool, count }));
    return { tools, ...toolTotals(calls) };
}

function toolCells(summary: GroupSummary, glyphs: GlyphSet): Cell[] {
    const byGlyph = new Map<string, Cell & { count: number }>();
    for (const { tool, count } of summary.tools) {
        const look = toolGlyph(tool, glyphs);
        const seen = byGlyph.get(look.glyph);
        if (seen === undefined) {
            byGlyph.set(look.glyph, {
                text: '',
                priority: PRIORITY.tool,
                role: look.role,
                count,
            });
        } else {
            seen.count += count;
        }
    }
    return [...byGlyph].map(([glyph, entry]) => ({
        text: `${glyph}${String(entry.count)}`,
        priority: entry.priority,
        role: entry.role,
    }));
}

function countCells(summary: GroupSummary): Cell[] {
    const noun = summary.total === 1 ? 'call' : 'calls';
    const cells: Cell[] = [
        {
            text: `${String(summary.total)} ${noun}`,
            priority: PRIORITY.total,
            role: 'text',
        },
    ];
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
    return cells;
}

function summaryGroups(summary: GroupSummary, glyphs: GlyphSet): Group[] {
    if (summary.total === 0) {
        return [];
    }
    return [
        { cells: toolCells(summary, glyphs), priority: PRIORITY.tool },
        { cells: countCells(summary), priority: PRIORITY.total },
        {
            cells: [{ text: POINTER, priority: PRIORITY.pointer, role: 'dim' }],
            priority: PRIORITY.pointer,
        },
    ];
}

export function groupCells(summary: GroupSummary, glyphs: GlyphSet): Cell[] {
    return summaryGroups(summary, glyphs).flatMap((group) => group.cells);
}

interface RowSpan {
    text: string;
    role: Cell['role'];
}

function dim(text: string): RowSpan {
    return { text, role: 'dim' };
}

function groupSpans(group: Group, separator: string): RowSpan[] {
    const spans: RowSpan[] = [];
    for (const cell of group.cells) {
        if (spans.length > 0) {
            spans.push(dim(separator));
        }
        spans.push({ text: cell.text, role: cell.role });
    }
    return spans;
}

function rowSpans(groups: readonly Group[], columns: number): RowSpan[] {
    const fitted = fitRow(groups, columns - GROUP_SLACK);
    const spans: RowSpan[] = [];
    for (const group of fitted) {
        if (spans.length > 0) {
            spans.push(dim(GROUP_SEPARATOR));
        }
        const isTools = group.priority === PRIORITY.tool;
        const separator = isTools ? CELL_GAP : COUNT_SEPARATOR;
        spans.push(...groupSpans(group, separator));
    }
    return spans;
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
            sinceTurnMs: null,
            fingerprint: '',
        };
    });
}

export function registerToolGroup(on: On, config: HudConfig): void {
    on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
        if (e.props.isExpanded) {
            return next(e);
        }
        const { state, ui, clock } = createDeps($);
        const { feed } = await state.tools.get();
        const summary = summarizeGroup(resolveCalls(e.props, feed));
        const theme = resolveTheme(config.theme);
        const columns = e.viewport?.columns ?? FALLBACK_COLUMNS;
        const groups = summaryGroups(summary, config.glyphs);
        const spans = rowSpans(groups, columns).map((span) => ({
            text: span.text,
            color: theme.colors[span.role],
        }));
        const row = ui.line(e, spans);
        const calls = e.props.calls;
        const box = await pendingBox({
            ui,
            state,
            clock,
            e,
            theme,
            columns,
            calls,
            glyphs: config.glyphs,
        });
        if (box === null) {
            return row;
        }
        return ui.elements(e).Box({
            flexDirection: 'column',
            children: [row, box],
        });
    });
}
