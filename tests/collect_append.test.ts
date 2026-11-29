/**
 * Append collector: a stored main-loop assistant reply row has its id noted
 * (pending while a model step runs, on the newest main-loop reply entry when
 * none does); every other row is ignored, and the pending list keeps at most
 * 20 ids. The core runs against in-memory deps; one hook test checks the row
 * reaches the engine unchanged.
 */
import type { ReplyStats, SessionAppendInput } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import { recordAppendWith } from '../src/signals/collect_append';
import { createFakeDeps } from './support/fake_deps';
import type { FakeDeps } from './support/fake_deps';

function reply(key: string, agentId: string | null): ReplyStats {
    return {
        key,
        turn: 0,
        model: null,
        effort: null,
        isThinking: false,
        usage: {
            input: 0,
            cacheRead: 0,
            cacheWrite5m: 0,
            cacheWrite1h: 0,
            output: 0,
        },
        apiMs: 0,
        agentId,
        rows: [],
    };
}

function row(
    uuid: string,
    patch: Partial<SessionAppendInput> = {},
): SessionAppendInput {
    return {
        message: { type: 'assistant', role: 'assistant', content: [] },
        door: 'response',
        origin: { kind: 'model', model: 'claude-test-model' },
        uuid,
        ...patch,
    };
}

async function stepping(pending: string[] = []): Promise<FakeDeps> {
    const deps = createFakeDeps();
    await deps.state.step.update((step) => ({ ...step, phase: 'writing' }));
    await deps.state.pendingRows.update(() => pending);
    return deps;
}

describe('collectAppend', () => {
    test('a main reply row during a step joins the pending list', async () => {
        const deps = await stepping(['r0']);
        await recordAppendWith(deps, row('r1'));
        expect(await deps.state.pendingRows.get()).toEqual(['r0', 'r1']);
    });

    test('a main reply row with no step joins the newest main reply', async () => {
        const deps = createFakeDeps();
        await deps.state.replies.update(() => [
            reply('0:1', null),
            reply('0:2', null),
            reply('a:1', 'a'),
        ]);
        await recordAppendWith(deps, row('r1'));
        const list = await deps.state.replies.get();
        expect(list[0]?.rows).toEqual([]);
        expect(list[1]?.rows).toEqual(['r1']);
        expect(list[2]?.rows).toEqual([]);
        expect(await deps.state.pendingRows.get()).toEqual([]);
    });

    test('other rows are ignored', async () => {
        const deps = await stepping();
        const user = { message: { type: 'user', role: 'user', content: [] } };
        const tool = { door: 'tool-result' };
        const notice = { message: { type: 'system', content: [] } };
        const attach = { message: { type: 'attachment', content: [] } };
        await recordAppendWith(
            deps,
            row('u1', user as Partial<SessionAppendInput>),
        );
        await recordAppendWith(
            deps,
            row('t1', tool as Partial<SessionAppendInput>),
        );
        await recordAppendWith(
            deps,
            row('n1', notice as Partial<SessionAppendInput>),
        );
        await recordAppendWith(
            deps,
            row('a1', attach as Partial<SessionAppendInput>),
        );
        await recordAppendWith(deps, row('s1', { agentId: 'agent-1' }));
        expect(await deps.state.pendingRows.get()).toEqual([]);
        expect(await deps.state.replies.get()).toEqual([]);
    });

    test('the 21st pending id drops the oldest', async () => {
        const ids = Array.from({ length: 20 }, (_, i) => `r${String(i)}`);
        const deps = await stepping(ids);
        await recordAppendWith(deps, row('r20'));
        const pending = await deps.state.pendingRows.get();
        expect(pending).toHaveLength(20);
        expect(pending[0]).toBe('r1');
        expect(pending.at(-1)).toBe('r20');
    });
});

describe('the append hook', () => {
    test('the row reaches the engine unchanged when the collector fails', async ($, on) => {
        const input = row('r1');
        const seen: SessionAppendInput[] = [];
        on('session.append', (_api, e, next) => {
            seen.push(e);
            return next(e);
        });
        await (
            $.session as unknown as {
                append: (e: SessionAppendInput) => Promise<unknown>;
            }
        ).append(input);
        expect(seen.at(-1)).toEqual(input);
    });
});
