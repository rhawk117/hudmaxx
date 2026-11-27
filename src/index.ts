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
import { recordMeasure, sampleUsage } from './signals/collect_measure';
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
import { registerBand } from './surfaces/band';
import { registerCodeBlock } from './surfaces/code_block';
import { openPaneOnTurnStart, registerPane } from './surfaces/pane';
import { registerReplyCard } from './surfaces/reply_card';
import { registerStatusLine } from './surfaces/statusline';
import { registerToolGroup } from './surfaces/tool_group';

function registerSessionEvents(on: On): void {
    on('classic.SessionStart', async ($, e, next) => {
        await recordSessionStart($, e);
        await reloadSnapshot($, e);
        startTicker($);
        await refreshGit($);
        return next(e);
    });
}

function registerMeasureEvents(on: On): void {
    on('session.measure', async ($, e, next) => {
        await recordMeasure($, e);
        return next(e);
    });
}

function registerTurnEvents(on: On): void {
    on('turn.start', async ($, e, next) => {
        await recordTurnStart($, e);
        await resetToolLoop($);
        await openPaneOnTurnStart($);
        return next(e);
    });
    on('turn.complete', async ($, e, next) => {
        await recordTurnComplete($, e);
        await sampleUsage($);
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
            await recordStepChunk($, chunk);
            yield chunk;
        }
        const result = await stream.result;
        await finishModelStep($, e, { startedAt, result });
        return result;
    });
}

function registerToolEvents(on: On, config: HudConfig): void {
    on('tool.call', async ($, e, next) => {
        const open = await beginToolCall($, e, config);
        await beginAgentTool($, e);
        let reply;
        try {
            reply = await next(e);
        } catch (error) {
            await finishToolCall($, open, { kind: 'failure', error });
            await finishAgentTool($, e);
            throw error;
        }
        await finishToolCall($, open, { kind: 'reply', reply });
        await finishAgentTool($, e);
        return reply;
    });
}

function registerAgentEvents(on: On): void {
    on('agent.spawn', async ($, e, next) => {
        const result = await next(e);
        await recordAgentSpawn($, e, result);
        return result;
    });
    on('agent.report', async ($, e, next) => {
        await recordAgentReport($, e);
        return next(e);
    });
}

export function register(on: On, options: unknown): void {
    const config = parseConfig(options);
    registerSessionEvents(on);
    registerMeasureEvents(on);
    registerStepEvents(on);
    registerTurnEvents(on);
    registerToolEvents(on, config);
    registerAgentEvents(on);
    registerStatusLine(on, config);
    registerBand(on, config);
    registerToolGroup(on, config);
    registerPane(on, config);
    registerReplyCard(on, config);
    registerCodeBlock(on, config);
}
