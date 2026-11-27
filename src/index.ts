/**
 * Entry module of the hudmaxx mod. Claude Code calls register once when the
 * plugin loads.
 */
import type { On } from 'claude-code';

import { registerCollectSession } from './signals/collect_session';
import { registerCollectStep } from './signals/collect_step';
import { parseConfig } from './signals/config';
import { registerStatusLine } from './surfaces/statusline';

export function register(on: On, options: unknown): void {
    const config = parseConfig(options);
    registerCollectSession(on);
    registerCollectStep(on);
    registerStatusLine(on, config);
}
