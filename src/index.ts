/**
 * Entry module of the hudmaxx mod. Claude Code calls register once when the
 * plugin loads.
 */
import type { Args, EngineInterface, On } from 'claude-code';

import { guarded } from './adapter/guard';
import {
    beginAgentTool,
    finishAgentTool,
    recordAgentReport,
    recordAgentSpawn,
} from './signals/collect_agents';
import { refreshGit } from './signals/collect_git';
import { recordAppend } from './signals/collect_append';
import { recordMermaid } from './signals/collect_mermaid';
import { recordMeasure, sampleUsage } from './signals/collect_measure';
import { loadAnswers, recordAnswers } from './signals/collect_questions';
import {
    clearPermission,
    openPermission,
    recordPermissionAsk,
    settlePermission,
} from './signals/collect_permission';
import { recordSessionStart } from './signals/collect_session';
import {
    beginModelStep,
    readStepStart,
    finishModelStep,
    recordStepChunk,
} from './signals/collect_step';
import {
    beginToolCall,
    finishToolCall,
    resetToolLoop,
} from './signals/collect_tools';
import type { Started, ToolOutcome } from './signals/collect_tools';
import { recordTurnComplete, recordTurnStart } from './signals/collect_turn';
import { parseConfig } from './signals/config';
import type { HudConfig } from './signals/config';
import { reloadSnapshot, writeSnapshot } from './signals/persist';
import { startFrames, stopFrames } from './signals/animate';
import { startTicker } from './signals/ticker';
import { registerAskQuestion } from './surfaces/ask_question';
import { registerBand } from './surfaces/band';
import { registerAgentMessage } from './surfaces/agent_message';
import { registerAgentRow } from './surfaces/agent_row';
import { registerCodeBlock } from './surfaces/code_block';
import { openBoxOnTurnStart } from './surfaces/pane';
import { registerReplyCard } from './surfaces/reply_card';
import { registerSpinner } from './surfaces/spinner';
import { registerStatusLine } from './surfaces/statusline';
import {
    announceCacheCold,
    announceCacheMiss,
    announcePace,
    announceLoop,
} from './surfaces/toasts';
import { registerToolGroup } from './surfaces/tool_group';
import { registerToolUse } from './surfaces/tool_use';

function registerSessionEvents(on: On, config: HudConfig): void {
    on('classic.SessionStart', async ($, e, next) => {
        await guarded($, 'recordSessionStart', () => recordSessionStart($, e));
        await guarded($, 'reloadSnapshot', () => reloadSnapshot($, e));
        await guarded($, 'loadAnswers', () => loadAnswers($));
        await guarded($, 'startTicker', () => {
            startTicker($, () => announceCacheCold($, config));
            return Promise.resolve();
        });
        await guarded($, 'refreshGit', () => refreshGit($));
        return next(e);
    }).catch(($, e, next) => next(e));
}

function registerSessionEnd(on: On): void {
    on('session.end', async ($, e, next) => {
        stopFrames();
        return next(e);
    }).catch(($, e, next) => next(e));
}

function registerMeasureEvents(on: On): void {
    on('session.measure', async ($, e, next) => {
        await guarded($, 'recordMeasure', () => recordMeasure($, e));
        return next(e);
    });
}

function registerAppendEvents(on: On): void {
    on('session.append', async ($, e, next) => {
        await guarded($, 'recordAppend', () => recordAppend($, e));
        return next(e);
    }).catch(($, e, next) => next(e));
}

function registerTurnEvents(on: On, config: HudConfig): void {
    on('turn.start', async ($, e, next) => {
        await guarded($, 'recordTurnStart', () => recordTurnStart($, e));
        await guarded($, 'resetToolLoop', () => resetToolLoop($));
        await guarded($, 'openBoxOnTurnStart', () => openBoxOnTurnStart($));
        await guarded($, 'startFrames', () => {
            startFrames($);
            return Promise.resolve();
        });
        return next(e);
    });
    on('turn.complete', async ($, e, next) => {
        stopFrames();
        await guarded($, 'recordTurnComplete', () => recordTurnComplete($, e));
        await guarded($, 'clearPermission', () => clearPermission($));
        await guarded($, 'sampleUsage', () => sampleUsage($, e));
        await guarded($, 'writeSnapshot', () => writeSnapshot($));
        await guarded($, 'announcePace', () => announcePace($, config));
        await guarded($, 'recordMermaid', () => recordMermaid($, e));
        await guarded($, 'refreshGit', () => refreshGit($));
        return next(e);
    });
}

function registerStepEvents(on: On): void {
    on('turn.step', async function* ($, e, next) {
        const startedAt = await guarded($, 'readStepStart', () =>
            readStepStart($),
        );
        await guarded($, 'beginModelStep', () => beginModelStep($, e));
        const stream = next(e);
        for await (const chunk of stream) {
            await guarded($, 'recordStepChunk', () =>
                recordStepChunk($, e, chunk),
            );
            yield chunk;
        }
        const result = await stream.result;
        await guarded($, 'finishModelStep', () =>
            finishModelStep($, e, { startedAt: startedAt ?? 0, result }),
        );
        await guarded($, 'announceCacheMiss', () => announceCacheMiss($));
        return result;
    });
}

interface FinishedCall {
    readonly e: Args<'tool.call'>;
    readonly open: Started | null;
    readonly outcome: ToolOutcome;
}

async function finishCall(
    $: EngineInterface,
    call: FinishedCall,
): Promise<void> {
    const { e, open, outcome } = call;
    await guarded($, 'finishToolCall', () => finishToolCall($, open, outcome));
    await guarded($, 'settlePermission', () => settlePermission($, e, outcome));
    await guarded($, 'finishAgentTool', () => finishAgentTool($, e));
}

function registerToolEvents(on: On, config: HudConfig): void {
    on('tool.call', async ($, e, next) => {
        const open = await guarded($, 'beginToolCall', () =>
            beginToolCall($, e, config),
        );
        await guarded($, 'announceLoop', () => announceLoop($));
        await guarded($, 'beginAgentTool', () => beginAgentTool($, e));
        let reply;
        try {
            reply = await next(e);
        } catch (error) {
            await finishCall($, {
                e,
                open,
                outcome: { kind: 'failure', error },
            });
            throw error;
        }
        await finishCall($, { e, open, outcome: { kind: 'reply', reply } });
        await guarded($, 'recordAnswers', () => recordAnswers($, e, reply));
        return reply;
    }).catch(($, e, next) => next(e));
}

function registerPermissionEvents(on: On): void {
    on('tool.check', async ($, e, next) => {
        const answer = await next(e);
        await guarded($, 'recordPermissionAsk', () =>
            recordPermissionAsk($, e, answer),
        );
        return answer;
    }).catch(($, e, next) => next(e));
    on('classic.PermissionRequest', async ($, e, next) => {
        const answer = await next(e);
        await guarded($, 'openPermission', () => openPermission($, e));
        return answer;
    }).catch(($, e, next) => next(e));
}

function registerAgentEvents(on: On): void {
    on('agent.spawn', async ($, e, next) => {
        const result = await next(e);
        await guarded($, 'recordAgentSpawn', () =>
            recordAgentSpawn($, e, result),
        );
        return result;
    }).catch(($, e, next) => next(e));
    on('agent.report', async ($, e, next) => {
        await guarded($, 'recordAgentReport', () => recordAgentReport($, e));
        return next(e);
    }).catch(($, e, next) => next(e));
}

export function register(on: On, options: unknown): void {
    const config = parseConfig(options);
    registerSessionEvents(on, config);
    registerSessionEnd(on);
    registerMeasureEvents(on);
    registerStepEvents(on);
    registerAppendEvents(on);
    registerTurnEvents(on, config);
    registerToolEvents(on, config);
    registerPermissionEvents(on);
    registerAgentEvents(on);
    registerStatusLine(on, config);
    registerBand(on, config);
    registerToolGroup(on, config);
    registerToolUse(on, config);
    registerAgentRow(on, config);
    registerReplyCard(on, config);
    registerAgentMessage(on, config);
    registerCodeBlock(on, config);
    registerAskQuestion(on, config);
    registerSpinner(on, config);
}
