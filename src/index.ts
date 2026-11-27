/**
 * Entry module of the hudmaxx mod. Claude Code calls register once when the
 * plugin loads.
 */
import type { On } from 'claude-code';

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
    finishModelStep,
    recordStepChunk,
} from './signals/collect_step';
import {
    beginToolCall,
    finishToolCall,
    resetToolLoop,
} from './signals/collect_tools';
import { recordTurnComplete, recordTurnStart } from './signals/collect_turn';
import { parseConfig } from './signals/config';
import type { HudConfig } from './signals/config';
import { reloadSnapshot, writeSnapshot } from './signals/persist';
import { startTicker } from './signals/ticker';
import { registerAskQuestion } from './surfaces/ask_question';
import { registerBand } from './surfaces/band';
import { registerAgentRow } from './surfaces/agent_row';
import { registerCodeBlock } from './surfaces/code_block';
import { openPaneOnTurnStart, registerPane } from './surfaces/pane';
import { registerReplyCard } from './surfaces/reply_card';
import { registerStatusLine } from './surfaces/statusline';
import {
    announceCacheCold,
    announceCacheMiss,
    announcePace,
    announceLoop,
} from './surfaces/toasts';
import { registerToolGroup } from './surfaces/tool_group';
import { registerToolUse } from './surfaces/tool_use';

function ignoreFailure(): null {
    // NOTE:: a failing collector must never block the engine's event
    return null;
}

function registerSessionEvents(on: On, config: HudConfig): void {
    on('classic.SessionStart', async ($, e, next) => {
        await recordSessionStart($, e).catch(ignoreFailure);
        await reloadSnapshot($, e).catch(ignoreFailure);
        await loadAnswers($).catch(ignoreFailure);
        startTicker($, () => announceCacheCold($, config));
        await refreshGit($).catch(ignoreFailure);
        return next(e);
    }).catch(($, e, next) => next(e));
}

function registerMeasureEvents(on: On): void {
    on('session.measure', async ($, e, next) => {
        await recordMeasure($, e);
        return next(e);
    });
}

function registerAppendEvents(on: On): void {
    on('session.append', async ($, e, next) => {
        await recordAppend($, e).catch(ignoreFailure);
        return next(e);
    }).catch(($, e, next) => next(e));
}

function registerTurnEvents(on: On, config: HudConfig): void {
    on('turn.start', async ($, e, next) => {
        await recordTurnStart($, e);
        await resetToolLoop($);
        await openPaneOnTurnStart($);
        return next(e);
    });
    on('turn.complete', async ($, e, next) => {
        await recordTurnComplete($, e);
        await clearPermission($).catch(ignoreFailure);
        await recordMermaid($, e);
        await sampleUsage($, e);
        await announcePace($, config);
        await refreshGit($);
        await writeSnapshot($);
        return next(e);
    });
}

function registerStepEvents(on: On): void {
    on('turn.step', async function* ($, e, next) {
        const startedAt = await beginModelStep($, e);
        const stream = next(e);
        for await (const chunk of stream) {
            await recordStepChunk($, e, chunk);
            yield chunk;
        }
        const result = await stream.result;
        await finishModelStep($, e, { startedAt, result });
        await announceCacheMiss($);
        return result;
    });
}

function registerToolEvents(on: On, config: HudConfig): void {
    on('tool.call', async ($, e, next) => {
        const open = await beginToolCall($, e, config).catch(ignoreFailure);
        await announceLoop($).catch(ignoreFailure);
        await beginAgentTool($, e).catch(ignoreFailure);
        let reply;
        try {
            reply = await next(e);
        } catch (error) {
            await finishToolCall($, open, { kind: 'failure', error }).catch(
                ignoreFailure,
            );
            await settlePermission($, e, { kind: 'failure', error }).catch(
                ignoreFailure,
            );
            await finishAgentTool($, e).catch(ignoreFailure);
            throw error;
        }
        await finishToolCall($, open, { kind: 'reply', reply }).catch(
            ignoreFailure,
        );
        await settlePermission($, e, { kind: 'reply', reply }).catch(
            ignoreFailure,
        );
        await finishAgentTool($, e).catch(ignoreFailure);
        await recordAnswers($, e, reply).catch(ignoreFailure);
        return reply;
    }).catch(($, e, next) => next(e));
}

function registerPermissionEvents(on: On): void {
    on('tool.check', async ($, e, next) => {
        const answer = await next(e);
        await recordPermissionAsk($, e, answer).catch(ignoreFailure);
        return answer;
    }).catch(($, e, next) => next(e));
    on('classic.PermissionRequest', async ($, e, next) => {
        const answer = await next(e);
        await openPermission($, e).catch(ignoreFailure);
        return answer;
    }).catch(($, e, next) => next(e));
}

function registerAgentEvents(on: On): void {
    on('agent.spawn', async ($, e, next) => {
        const result = await next(e);
        await recordAgentSpawn($, e, result).catch(ignoreFailure);
        return result;
    }).catch(($, e, next) => next(e));
    on('agent.report', async ($, e, next) => {
        await recordAgentReport($, e).catch(ignoreFailure);
        return next(e);
    }).catch(($, e, next) => next(e));
}

export function register(on: On, options: unknown): void {
    const config = parseConfig(options);
    registerSessionEvents(on, config);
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
    registerPane(on, config);
    registerReplyCard(on, config);
    registerCodeBlock(on, config);
    registerAskQuestion(on, config);
}
