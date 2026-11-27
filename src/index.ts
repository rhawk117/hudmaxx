/**
 * Entry module of the hudmaxx mod. Claude Code calls register once when the
 * plugin loads.
 */
import type { On } from 'claude-code';

import { registerCollectGit } from './signals/collect_git';
import { registerCollectMeasure } from './signals/collect_measure';
import { registerCollectSession } from './signals/collect_session';
import { registerCollectStep } from './signals/collect_step';
import { registerCollectTools } from './signals/collect_tools';
import { registerCollectTurn } from './signals/collect_turn';
import { parseConfig } from './signals/config';
import { registerPersist } from './signals/persist';
import { registerStatusLine } from './surfaces/statusline';

export function register(on: On, options: unknown): void {
    const config = parseConfig(options);
    registerCollectSession(on);
    registerCollectMeasure(on);
    registerCollectStep(on);
    registerCollectTurn(on);
    registerCollectTools(on, config);
    registerCollectGit(on);
    registerPersist(on);
    registerPersist(on);
    registerStatusLine(on, config);
}
