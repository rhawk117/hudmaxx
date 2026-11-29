/**
 * Session adapter: id, usage, engine version and model id behind a small
 * interface. createSession captures the API object so collectors never touch
 * `$.session` directly.
 */
import type {
    EngineInterface,
    SessionUsage,
    SessionUsageArgs,
    SessionVersion,
} from 'claude-code';

export interface Session {
    id: () => Promise<string>;
    usage: (args?: SessionUsageArgs) => Promise<SessionUsage>;
    version: () => Promise<SessionVersion>;
    model: () => Promise<string>;
}

export function createSession($: Pick<EngineInterface, 'session'>): Session {
    function id(): Promise<string> {
        return $.session.id();
    }

    function usage(args?: SessionUsageArgs): Promise<SessionUsage> {
        return $.session.usage({ breakdown: 'summary', ...args });
    }

    function version(): Promise<SessionVersion> {
        return $.session.version();
    }

    function model(): Promise<string> {
        return $.session.model();
    }

    return { id, usage, version, model };
}
