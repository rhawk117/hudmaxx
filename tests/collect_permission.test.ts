/**
 * Permission collector: an ask verdict is stored as pending and not open, the
 * record opens only when the permission dialog fires, and it is cleared when
 * the call ends, counting an approval only for an open record whose call ran.
 * Both hooks hand back what the engine resolved. The kit copies results
 * across its boundary, so the hooks are checked by deep equality. Writes are
 * captured through stubs of the state calls.
 */
import type {
    On,
    PermissionState,
    ToolCall,
    ToolCheckResult,
} from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import { defaults } from '../src/adapter/state';
import { fingerprint } from '../src/signals/fingerprint';

const NOW = 9_000;
const CALL_ID = 'call-1';
const AGENT_ID = 'agent-1';
const OLD_AT = 1_000;
const OLD_TOOK_MS = 500;
const SEEN_TWICE = 2;
const INPUT = { command: 'ls' };

const ASK: ToolCheckResult = {
    decision: 'ask',
    reason: 'needs a person',
    rule: 'Bash(ls:*)',
};
const ALLOW: ToolCheckResult = { decision: 'allow' };
const DENY: ToolCheckResult = { decision: 'deny', reason: 'blocked' };

const CHECK = {
    tool: 'Bash',
    input: INPUT,
    // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
    tool_use_id: CALL_ID,
};
const REQUEST = {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_name is the engine's field name
    tool_name: 'Bash',
    // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_input is the engine's field name
    tool_input: INPUT,
};
const CALL = {
    tool: 'Bash',
    // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
    tool_use_id: CALL_ID,
    command: 'ls',
};
const RAN = { result: 'ok' };
const REFUSED = { isError: true as const, result: null, text: 'refused' };

interface StateWrite {
    key: string;
    value: unknown;
}

function oldCall(id: string, durationMs: number | null): ToolCall {
    return {
        id,
        at: OLD_AT,
        turn: 1,
        agentId: null,
        tool: 'Bash',
        target: 'ls',
        result: '',
        sinceTurnMs: null,
        durationMs,
        status: 'ok',
        error: null,
        fingerprint: fingerprint('Bash', INPUT),
    };
}

function stubState(on: On): {
    latest: () => PermissionState | null;
    hold: (key: string, value: unknown) => void;
} {
    const held = new Map<string, unknown>(Object.entries(defaults));
    let latest: PermissionState | null = null;
    on('clock.now', () => ({ value: NOW }));
    on('state.get', (_api, e) => {
        const key = (e as unknown as StateWrite).key;
        return { value: { value: held.get(key), version: 1 } };
    });
    on('state.set', (_api, e) => {
        const write = e as unknown as StateWrite;
        held.set(write.key, write.value);
        if (write.key === 'permission') {
            latest = write.value as PermissionState;
        }
        return { value: { isSet: true, version: 1 } };
    });
    return {
        latest: () => latest,
        hold: (key, value) => held.set(key, value),
    };
}

async function ask($: Engine, extra: object = {}): Promise<unknown> {
    return $.tool.check({ ...CHECK, ...extra });
}

async function openDialog($: Engine): Promise<unknown> {
    return $.classic.PermissionRequest(REQUEST);
}

async function endCall($: Engine): Promise<unknown> {
    return $.tool.call(CALL as never);
}

describe('collectPermission', () => {
    test('stores an ask as pending and closed', async ($, on) => {
        const seen = stubState(on);
        on('tool.check', () => ASK);
        await ask($);
        const pending = seen.latest()?.pending;
        expect(pending?.toolUseId).toBe(CALL_ID);
        expect(pending?.open).toBe(false);
        expect(pending?.tool).toBe('Bash');
        expect(pending?.summary).toBe('ls');
        expect(pending?.askedAt).toBe(NOW);
    });

    test('an ask from the main conversation has no agent and no earlier calls', async ($, on) => {
        const seen = stubState(on);
        on('tool.check', () => ASK);
        await ask($);
        const pending = seen.latest()?.pending;
        expect(pending?.reason).toBe('needs a person');
        expect(pending?.rule).toBe('Bash(ls:*)');
        expect(pending?.agentId).toBeNull();
        expect(pending?.agentName).toBeNull();
        expect(pending?.seenCount).toBe(0);
        expect(pending?.seenLastAt).toBeNull();
    });

    test('counts earlier calls with the same fingerprint and when the last ended', async ($, on) => {
        const seen = stubState(on);
        seen.hold('tools', {
            feed: [
                oldCall('a', OLD_TOOK_MS),
                oldCall('b', null),
                oldCall(CALL_ID, null),
                { ...oldCall('c', OLD_TOOK_MS), fingerprint: 'other' },
            ],
            fingerprints: {},
            loop: null,
        });
        on('tool.check', () => ASK);
        await ask($);
        const pending = seen.latest()?.pending;
        expect(pending?.seenCount).toBe(SEEN_TWICE);
        expect(pending?.seenLastAt).toBe(OLD_AT + OLD_TOOK_MS);
    });

    test('names the asking agent from the agents state', async ($, on) => {
        const seen = stubState(on);
        seen.hold('agents', [{ id: AGENT_ID, name: 'reviewer' }]);
        on('tool.check', () => ASK);
        await ask($, { agentId: AGENT_ID });
        expect(seen.latest()?.pending?.agentId).toBe(AGENT_ID);
        expect(seen.latest()?.pending?.agentName).toBe('reviewer');
    });
});

describe('collectPermission verdicts', () => {
    test('stores nothing for allow and deny and hands each verdict back', async ($, on) => {
        const seen = stubState(on);
        let verdict: ToolCheckResult = ALLOW;
        on('tool.check', () => verdict);
        expect(await ask($)).toStrictEqual(ALLOW);
        verdict = DENY;
        expect(await ask($)).toStrictEqual(DENY);
        expect(seen.latest()).toBeNull();
    });

    test('hands the ask verdict back unchanged', async ($, on) => {
        stubState(on);
        on('tool.check', () => ASK);
        expect(await ask($)).toStrictEqual(ASK);
    });

    test('the dialog opens the record and its answer is handed back', async ($, on) => {
        const seen = stubState(on);
        const answer = {};
        on('tool.check', () => ASK);
        on('classic.PermissionRequest', () => answer);
        await ask($);
        expect(seen.latest()?.pending?.open).toBe(false);
        expect(await openDialog($)).toStrictEqual(answer);
        expect(seen.latest()?.pending?.open).toBe(true);
    });

    test('a dialog for another tool leaves the record closed', async ($, on) => {
        const seen = stubState(on);
        on('tool.check', () => ASK);
        on('classic.PermissionRequest', () => ({}));
        await ask($);
        await $.classic.PermissionRequest({
            ...REQUEST,
            // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_name is the engine's field name
            tool_name: 'Edit',
        });
        expect(seen.latest()?.pending?.open).toBe(false);
    });
});

describe('collectPermission turn end', () => {
    test('a turn that completes clears a pending permission', async ($, on) => {
        const seen = stubState(on);
        on('tool.check', () => ASK);
        on('turn.complete', () => ({ text: '' }));
        await ask($);
        expect(seen.latest()?.pending).not.toBeNull();
        await $.turn.complete({
            answer: '',
            durationMs: 1,
            isAborted: false,
            turnId: 't1',
            reason: 'answer',
        });
        expect(seen.latest()?.pending).toBeNull();
    });
});

describe('collectPermission settle', () => {
    test('an open record whose call ran is cleared and counted once', async ($, on) => {
        const seen = stubState(on);
        let verdict: ToolCheckResult = ASK;
        on('tool.check', () => verdict);
        on('classic.PermissionRequest', () => ({}));
        on('tool.call', () => RAN);
        await ask($);
        await openDialog($);
        verdict = ALLOW;
        await endCall($);
        expect(seen.latest()?.pending).toBeNull();
        expect(seen.latest()?.approvals).toBe(1);
    });

    test('a call refused at the dialog counts nothing', async ($, on) => {
        const seen = stubState(on);
        let verdict: ToolCheckResult = ASK;
        on('tool.check', () => verdict);
        on('classic.PermissionRequest', () => ({}));
        on('tool.call', () => REFUSED);
        await ask($);
        await openDialog($);
        verdict = ALLOW;
        await endCall($);
        expect(seen.latest()?.pending).toBeNull();
        expect(seen.latest()?.approvals).toBe(0);
    });

    test('a record that never opened is cleared without a count', async ($, on) => {
        const seen = stubState(on);
        let verdict: ToolCheckResult = ASK;
        on('tool.check', () => verdict);
        on('tool.call', () => RAN);
        await ask($);
        verdict = ALLOW;
        await endCall($);
        expect(seen.latest()?.pending).toBeNull();
        expect(seen.latest()?.approvals).toBe(0);
    });
});
