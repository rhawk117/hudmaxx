/**
 * Agents tab: one row per agent, running ones first and then newest first.
 * Each row carries a status glyph, the name in its type color, the type, the
 * model, the current action and the elapsed time. Pure: the view comes in,
 * rows of cells go out.
 */
import type { AgentFacts } from '../../adapter/state';
import { statusGlyph, toolGlyph } from '../../palette/glyphs';
import type { ColorRole } from '../../palette/themes';
import { formatDuration } from '../../render/format';
import { fitSegments } from '../../render/layout';
import type { Cell } from '../../render/layout';
import { truncate } from '../../render/width';

import type { PaneView, TabBuilder } from './index';

const CELL_GAP = ' ';
const NO_AGENTS = 'no agents yet';
const IDLE = 'idle';
const DONE = 'done';

const NAME_PRIORITY = 5;
const ACTION_PRIORITY = 4;
const ELAPSED_PRIORITY = 3;
const TYPE_PRIORITY = 2;
const MODEL_PRIORITY = 1;
const MODEL_INDEX = 2;

const TYPE_ROLES: Readonly<Record<string, ColorRole>> = {
    'general-purpose': 'agentGeneral',
    Explore: 'agentExplore',
    Plan: 'agentPlan',
};

function agentTypeRole(type: string): ColorRole {
    return TYPE_ROLES[type] ?? 'agentOther';
}

function orderAgents(agents: readonly AgentFacts[]): AgentFacts[] {
    return [...agents].sort((a, b) => {
        const aRunning = a.endedAt === null ? 1 : 0;
        const bRunning = b.endedAt === null ? 1 : 0;
        if (aRunning !== bRunning) {
            return bRunning - aRunning;
        }
        return b.startedAt - a.startedAt;
    });
}

function actionText(agent: AgentFacts, view: PaneView): string {
    if (agent.endedAt !== null) {
        return DONE;
    }
    if (agent.currentTool === null) {
        return IDLE;
    }
    const glyph = toolGlyph(agent.currentTool, view.glyphs).glyph;
    const target =
        agent.currentTarget === null ? '' : ` ${agent.currentTarget}`;
    return `${glyph} ${agent.currentTool}${target}`;
}

function elapsedText(agent: AgentFacts, now: number): string {
    const end = agent.endedAt ?? now;
    return formatDuration(Math.max(0, end - agent.startedAt));
}

function agentRow(agent: AgentFacts, view: PaneView, columns: number): Cell[] {
    const isRunning = agent.endedAt === null;
    const status = statusGlyph(isRunning ? 'running' : 'ok', view.glyphs);
    const cells: Cell[] = [
        {
            text: `${status} ${agent.name}`,
            priority: NAME_PRIORITY,
            role: agentTypeRole(agent.type),
        },
        { text: agent.type, priority: TYPE_PRIORITY, role: 'dim' },
        {
            text: actionText(agent, view),
            priority: ACTION_PRIORITY,
            role: isRunning ? 'text' : 'dim',
        },
        {
            text: elapsedText(agent, view.now),
            priority: ELAPSED_PRIORITY,
            role: 'dim',
        },
    ];
    if (agent.model !== null) {
        cells.splice(MODEL_INDEX, 0, {
            text: agent.model,
            priority: MODEL_PRIORITY,
            role: 'dim',
        });
    }
    const fitted = fitSegments(cells, columns, CELL_GAP);
    return fitted.flatMap((cell, index) => {
        const text = truncate(cell.text, columns);
        if (index === 0) {
            return [{ ...cell, text }];
        }
        return [
            { text: CELL_GAP, priority: 0, role: 'dim' as const },
            { ...cell, text },
        ];
    });
}

export function agentsRows(
    view: PaneView,
    columns: number,
    maxRows: number,
): Cell[][] {
    if (view.agents.length === 0) {
        return [[{ text: NO_AGENTS, priority: 1, role: 'dim' }]];
    }
    return orderAgents(view.agents)
        .slice(0, Math.max(0, maxRows))
        .map((agent) => agentRow(agent, view, columns));
}

export const agentsTab: TabBuilder = (view, columns, rows) =>
    agentsRows(view, columns, rows);
