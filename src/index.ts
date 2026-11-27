/**
 * Entry module of the hudmaxx mod. Claude Code calls register once when the
 * plugin loads.
 */
import type { On } from 'claude-code';

import { registerCollectSession } from './signals/collect_session';
import { parseConfig } from './signals/config';

export function register(on: On, options: unknown): void {
    parseConfig(options);
    registerCollectSession(on);
}
