/**
 * Version-control adapter: reports the working copy a folder belongs to, or
 * null when the folder is in none or the host cannot tell.
 */
import type { EngineInterface, VcsWorkingCopy } from 'claude-code';

export interface Vcs {
    detect: (path: string) => Promise<VcsWorkingCopy | null>;
}

export function createVcs($: Pick<EngineInterface, 'vcs'>): Vcs {
    async function detect(path: string): Promise<VcsWorkingCopy | null> {
        try {
            return await $.vcs.detect({ path });
        } catch {
            return null;
        }
    }

    return { detect };
}
