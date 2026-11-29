/**
 * Permission collector: an ask verdict is stored as pending and not open, the
 * record opens only when the permission dialog fires, and it is cleared when
 * the call ends, counting an approval only for an open record whose call ran.
 * Both hooks hand back what the engine resolved. The kit copies results
 * across its boundary, so the hooks are checked by deep equality. The cores
 * run against in-memory deps, so only the hand-back tests drive the engine.
 */
import type { AgentFacts, Args, ToolCall, ToolCheckResult } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import {
    clearPermissionWith,
    openPermissionWith,
    recordPermissionAskWith,
    settlePermissionWith,
} from '../src/signals/collect_permission';
import type { ToolOutcome } from '../src/signals/collect_tools';
import { fingerprint } from '../src/signals/fingerprint';
import { createFakeDeps } from './support/fake_deps';
import type { FakeDeps } from './support/fake_deps';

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
const RAN: ToolOutcome = { kind: 'reply', reply: { result: 'ok' } };
const REFUSED: ToolOutcome = {
    kind: 'reply',
    reply: { isError: true, result: null, text: 'refused' },
};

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

const REVIEWER: AgentFacts = {
    id: AGENT_ID,
    name: 'reviewer',
    type: 'general-purpose',
    model: null,
    startedAt: OLD_AT,
    endedAt: null,
    currentTool: null,
    currentTarget: null,
};

const CHECK_ARGS = CHECK as unknown as Args<'tool.check'>;
const REQUEST_ARGS = REQUEST as unknown as Args<'classic.PermissionRequest'>;
const CALL_ARGS = CALL as unknown as Args<'tool.call'>;

async function asked(
    extra: object = {},
    prepare?: (deps: FakeDeps) => Promise<void>,
): Promise<FakeDeps> {
    const deps = createFakeDeps({ now: NOW });
    await prepare?.(deps);
    const e = { ...CHECK, ...extra } as unknown as Args<'tool.check'>;
    await recordPermissionAskWith(deps, e, ASK);
    return deps;
}

async function pendingOf(deps: FakeDeps): Promise<unknown> {
    return (await deps.state.permission.get()).pending;
}

describe('collectPermission', () => {
    test('stores an ask as pending and closed', async () => {
        const { pending } = await (await asked()).state.permission.get();
        expect(pending?.toolUseId).toBe(CALL_ID);
        expect(pending?.open).toBe(false);
        expect(pending?.tool).toBe('Bash');
        expect(pending?.summary).toBe('ls');
        expect(pending?.askedAt).toBe(NOW);
    });

    test('an ask from the main conversation has no agent and no earlier calls', async () => {
        const { pending } = await (await asked()).state.permission.get();
        expect(pending?.reason).toBe('needs a person');
        expect(pending?.rule).toBe('Bash(ls:*)');
        expect(pending?.agentId).toBeNull();
        expect(pending?.agentName).toBeNull();
        expect(pending?.seenCount).toBe(0);
        expect(pending?.seenLastAt).toBeNull();
    });

    test('counts earlier calls with the same fingerprint and when the last ended', async () => {
        const deps = await asked({}, async (fake) => {
            await fake.state.tools.update((tools) => ({
                ...tools,
                feed: [
                    oldCall('a', OLD_TOOK_MS),
                    oldCall('b', null),
                    oldCall(CALL_ID, null),
                    { ...oldCall('c', OLD_TOOK_MS), fingerprint: 'other' },
                ],
            }));
        });
        const { pending } = await deps.state.permission.get();
        expect(pending?.seenCount).toBe(SEEN_TWICE);
        expect(pending?.seenLastAt).toBe(OLD_AT + OLD_TOOK_MS);
    });

    test('names the asking agent from the agents state', async () => {
        const deps = await asked({ agentId: AGENT_ID }, async (fake) => {
            await fake.state.agents.update(() => [REVIEWER]);
        });
        const { pending } = await deps.state.permission.get();
        expect(pending?.agentId).toBe(AGENT_ID);
        expect(pending?.agentName).toBe('reviewer');
    });
});

describe('collectPermission verdicts', () => {
    test('stores nothing for allow and deny', async () => {
        const deps = createFakeDeps({ now: NOW });
        await recordPermissionAskWith(deps, CHECK_ARGS, ALLOW);
        await recordPermissionAskWith(deps, CHECK_ARGS, DENY);
        expect(await pendingOf(deps)).toBeNull();
    });

    test('the dialog opens the record', async () => {
        const deps = await asked();
        await openPermissionWith(deps, REQUEST_ARGS);
        expect((await deps.state.permission.get()).pending?.open).toBe(true);
    });

    test('a dialog for another tool leaves the record closed', async () => {
        const deps = await asked();
        await openPermissionWith(deps, {
            ...REQUEST,
            // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_name is the engine's field name
            tool_name: 'Edit',
        } as unknown as Args<'classic.PermissionRequest'>);
        expect((await deps.state.permission.get()).pending?.open).toBe(false);
    });
});

describe('collectPermission turn end', () => {
    test('a turn that completes clears a pending permission', async () => {
        const deps = await asked();
        expect(await pendingOf(deps)).not.toBeNull();
        await clearPermissionWith(deps);
        expect(await pendingOf(deps)).toBeNull();
    });
});

describe('collectPermission settle', () => {
    test('an open record whose call ran is cleared and counted once', async () => {
        const deps = await asked();
        await openPermissionWith(deps, REQUEST_ARGS);
        await settlePermissionWith(deps, CALL_ARGS, RAN);
        const permission = await deps.state.permission.get();
        expect(permission.pending).toBeNull();
        expect(permission.approvals).toBe(1);
    });

    test('a call refused at the dialog counts nothing', async () => {
        const deps = await asked();
        await openPermissionWith(deps, REQUEST_ARGS);
        await settlePermissionWith(deps, CALL_ARGS, REFUSED);
        const permission = await deps.state.permission.get();
        expect(permission.pending).toBeNull();
        expect(permission.approvals).toBe(0);
    });

    test('a record that never opened is cleared without a count', async () => {
        const deps = await asked();
        await settlePermissionWith(deps, CALL_ARGS, RAN);
        const permission = await deps.state.permission.get();
        expect(permission.pending).toBeNull();
        expect(permission.approvals).toBe(0);
    });
});

async function ask($: Engine): Promise<unknown> {
    return $.tool.check(CHECK);
}

describe('the permission hooks', () => {
    test('hand each verdict back', async ($, on) => {
        mock.clock(on, { now: NOW });
        let verdict: ToolCheckResult = ALLOW;
        on('tool.check', () => verdict);
        expect(await ask($)).toStrictEqual(ALLOW);
        verdict = DENY;
        expect(await ask($)).toStrictEqual(DENY);
        verdict = ASK;
        expect(await ask($)).toStrictEqual(ASK);
    });

    test('the dialog answer is handed back', async ($, on) => {
        mock.clock(on, { now: NOW });
        const answer = {};
        on('classic.PermissionRequest', () => answer);
        expect(await $.classic.PermissionRequest(REQUEST)).toStrictEqual(
            answer,
        );
    });
});
