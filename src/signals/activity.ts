/**
 * Names what the primary agent is doing: the running tool with its target,
 * else the step phase, else waiting on agents while the turn is open. Pure; the phase and the feed arrive as arguments.
 */
import type { ToolCall } from '../adapter/state';

export type ActivityKind = 'idle' | 'thinking' | 'writing' | 'tool' | 'waiting';

export interface Activity {
    kind: ActivityKind;
    label: string;
}

const PHASE_LABELS: Readonly<Record<ActivityKind, string>> = {
    idle: 'idle',
    thinking: 'thinking',
    writing: 'writing',
    tool: 'working',
    waiting: 'waiting',
};

export interface ActivityContext {
    isTurnRunning: boolean;
    runningAgents: number;
}

function newestRunning(feed: readonly ToolCall[]): ToolCall | null {
    let newest: ToolCall | null = null;
    for (const call of feed) {
        if (call.status !== 'running' || call.agentId !== null) {
            continue;
        }
        if (newest === null || call.at >= newest.at) {
            newest = call;
        }
    }
    return newest;
}

function toolLabel(call: ToolCall): string {
    if (call.target === '') {
        return call.tool;
    }
    return `${call.tool} ${call.target}`;
}

function waitingLabel(agents: number): string {
    if (agents === 1) {
        return 'waiting on 1 agent';
    }
    return `waiting on ${String(agents)} agents`;
}

export function primaryActivity(
    phase: ActivityKind,
    feed: readonly ToolCall[],
    context: ActivityContext,
): Activity {
    const running = newestRunning(feed);
    if (running !== null) {
        return { kind: 'tool', label: toolLabel(running) };
    }
    if (
        phase === 'idle' &&
        context.isTurnRunning &&
        context.runningAgents > 0
    ) {
        return { kind: 'waiting', label: waitingLabel(context.runningAgents) };
    }
    return { kind: phase, label: PHASE_LABELS[phase] };
}
