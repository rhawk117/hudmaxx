/**
 * Agent row surface: draws each subagent as one line with a status glyph, the
 * model face, the name in its type color, the current tool, elapsed time, model, context
 * percent, a token sparkline and cost. Figures come from the row's props; the
 * current tool and target come from the agents atom.
 */
import type { EngineInterface, On } from 'claude-code';

import { createState } from '../adapter/state';
import type { AgentFacts, HudState as State } from '../adapter/state';
import { createUi } from '../adapter/ui';
import type { Ui } from '../adapter/ui';
import { faceFor } from '../palette/faces';
import { statusGlyph, toolGlyph } from '../palette/glyphs';
import type { GlyphSet, Status } from '../palette/glyphs';
import { resolveTheme } from '../palette/themes';
import type { ColorRole } from '../palette/themes';
import { fitSegments } from '../render/layout';
import type { Cell } from '../render/layout';
import { formatDuration, formatMoney, formatPercent } from '../render/format';
import { sparkline } from '../render/spark';
import { truncate } from '../render/width';
import type { HudConfig } from '../signals/config';

const SEPARATOR = '  ';
const SPARK_WIDTH = 8;
const TARGET_COLUMNS = 28;
const PERCENT = 100;
const CLAUDE_PREFIX = 'claude-';

const PRIORITY = {
    status: 9,
    face: 8,
    name: 7,
    tool: 6,
    elapsed: 5,
    model: 4,
    context: 3,
    spark: 2,
    cost: 1,
} as const;

export interface AgentRowView {
    status: Status;
    glyphs: GlyphSet;
    name: string;
    type: string;
    model: string | null;
    samples: readonly number[];
    contextPercent: number | null;
    tool: string | null;
    target: string | null;
    elapsedMs: number;
    cost: number | null;
}

export interface AgentRowDeps {
    state: State;
    ui: Ui;
}

interface RowProps {
    id: string;
    type: string;
    status: string;
    name?: string;
    description: string;
    model?: string;
    startTime: number;
    contextWindowSize?: number;
    tokenCount: number;
    tokenSamples: number[];
    cost?: { usd: number };
    isHidden: boolean;
}

function createDeps($: EngineInterface): AgentRowDeps {
    return {
        state: createState($),
        ui: createUi($),
    };
}

export function agentTypeRole(type: string): ColorRole {
    switch (type.toLowerCase()) {
        case 'general-purpose':
        case 'general':
            return 'agentGeneral';
        case 'explore':
            return 'agentExplore';
        case 'plan':
            return 'agentPlan';
        default:
            return 'agentOther';
    }
}

function rowStatus(status: string): Status {
    switch (status) {
        case 'running':
            return 'running';
        case 'waiting':
            return 'waiting';
        case 'completed':
            return 'ok';
        case 'failed':
        case 'killed':
            return 'failed';
        default:
            return 'idle';
    }
}

function shortModel(model: string): string {
    return model.startsWith(CLAUDE_PREFIX)
        ? model.slice(CLAUDE_PREFIX.length)
        : model;
}

function toolCell(view: AgentRowView): Cell | null {
    if (view.tool === null) {
        return null;
    }
    const look = toolGlyph(view.tool, view.glyphs);
    const target =
        view.target === null || view.target === ''
            ? ''
            : ` ${truncate(view.target, TARGET_COLUMNS)}`;
    return {
        text: `${look.glyph} ${view.tool}${target}`,
        priority: PRIORITY.tool,
        role: look.role,
    };
}

function faceCell(view: AgentRowView): Cell {
    const face = faceFor(view.model ?? '', view.contextPercent, view.glyphs);
    return { text: face.icon, priority: PRIORITY.face, role: face.hue };
}

export function agentRowCells(view: AgentRowView, columns: number): Cell[] {
    const cells: Array<Cell | null> = [
        {
            text: statusGlyph(view.status, view.glyphs),
            priority: PRIORITY.status,
            role: view.status === 'failed' ? 'bad' : 'ok',
        },
        faceCell(view),
        {
            text: truncate(view.name, TARGET_COLUMNS),
            priority: PRIORITY.name,
            role: agentTypeRole(view.type),
        },
        toolCell(view),
        {
            text: formatDuration(view.elapsedMs),
            priority: PRIORITY.elapsed,
            role: 'dim',
        },
        view.model === null
            ? null
            : {
                  text: shortModel(view.model),
                  priority: PRIORITY.model,
                  role: 'info',
              },
        view.contextPercent === null
            ? null
            : {
                  text: formatPercent(view.contextPercent),
                  priority: PRIORITY.context,
                  role: 'text',
              },
        {
            text: sparkline(view.samples, SPARK_WIDTH),
            priority: PRIORITY.spark,
            role: 'spark',
        },
        view.cost === null
            ? null
            : {
                  text: formatMoney(view.cost),
                  priority: PRIORITY.cost,
                  role: 'text',
              },
    ];
    const present = cells.filter((cell): cell is Cell => cell !== null);
    return fitSegments(present, columns, SEPARATOR);
}

function contextPercent(props: RowProps): number | null {
    const window = props.contextWindowSize;
    if (window === undefined || window <= 0) {
        return null;
    }
    return (props.tokenCount / window) * PERCENT;
}

function elapsedOf(
    props: RowProps,
    facts: AgentFacts | undefined,
    now: number,
): number {
    const started = props.startTime > 0 ? props.startTime : facts?.startedAt;
    if (started === undefined) {
        return 0;
    }
    return Math.max(0, (facts?.endedAt ?? now) - started);
}

function costOf(props: RowProps): number | null {
    return props.cost?.usd ?? null;
}

function modelOf(
    props: RowProps,
    facts: AgentFacts | undefined,
): string | null {
    return props.model ?? facts?.model ?? null;
}

function buildView(
    props: RowProps,
    facts: AgentFacts | undefined,
    clock: { now: number; glyphs: GlyphSet },
): AgentRowView {
    return {
        status: rowStatus(props.status),
        glyphs: clock.glyphs,
        name: props.name ?? props.description,
        type: props.type,
        model: modelOf(props, facts),
        samples: props.tokenSamples,
        contextPercent: contextPercent(props),
        tool: facts?.currentTool ?? null,
        target: facts?.currentTarget ?? null,
        elapsedMs: elapsedOf(props, facts, clock.now),
        cost: costOf(props),
    };
}

export function registerAgentRow(on: On, config: HudConfig): void {
    on('ui.render', { component: 'AgentRow' }, async ($, e, next) => {
        if (e.props.isHidden) {
            return next(e);
        }
        const { state, ui } = createDeps($);
        const { at } = await state.tick.get();
        const agents = await state.agents.get();
        const props = e.props as unknown as RowProps;
        const facts = agents.find((agent) => agent.id === props.id);
        const view = buildView(props, facts, {
            now: at,
            glyphs: config.glyphs,
        });
        const theme = resolveTheme(config.theme);
        const columns = e.props.columns ?? Number.POSITIVE_INFINITY;
        const cells = agentRowCells(view, columns);
        return ui.line(
            e,
            cells.map((cell, index) => ({
                text: (index > 0 ? SEPARATOR : '') + cell.text,
                color: theme.colors[cell.role],
            })),
        );
    });
}
