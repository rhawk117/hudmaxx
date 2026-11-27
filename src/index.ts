/**
 * Entry module of the hudmaxx mod. Claude Code calls register once when the
 * plugin loads.
 */
import type { On } from 'claude-code';

import { refreshGit } from './signals/collect_git';
import { recordMeasure, sampleUsage } from './signals/collect_measure';
import { recordSessionStart } from './signals/collect_session';
import { registerCollectStep } from './signals/collect_step';
import { registerCollectTools } from './signals/collect_tools';
import { recordTurnComplete, recordTurnStart } from './signals/collect_turn';
import { parseConfig } from './signals/config';
import { registerPersist } from './signals/persist';
import { registerStatusLine } from './surfaces/statusline';

function registerSessionEvents(on: On): void {
    on('classic.SessionStart', async ($, e, next) => {
        await recordSessionStart($, e);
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
        return next(e);
    });
    on('turn.complete', async ($, e, next) => {
        await recordTurnComplete($, e);
        await sampleUsage($);
        await refreshGit($);
        return next(e);
    });
}

export function register(on: On, options: unknown): void {
    const config = parseConfig(options);
    registerSessionEvents(on);
    registerMeasureEvents(on);
    registerCollectStep(on);
    registerTurnEvents(on);
    registerCollectTools(on, config);
    registerPersist(on);
    registerPersist(on);
    registerStatusLine(on, config);
}
