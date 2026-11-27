/**
 * Append collector: a stored main-loop assistant reply row has its id noted
 * (pending while a model step runs, on the newest main-loop reply entry when
 * none does); every other row is ignored, the row always reaches the engine
 * unchanged, and the pending list keeps at most 20 ids.
 */
import type { On, ReplyStats, SessionAppendInput } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

interface StateWrite {
    key: string;
    value: unknown;
}

type Held = Record<string, unknown>;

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

function stubState(on: On, initial: Held): StateWrite[] {
    const writes: StateWrite[] = [];
    const held = new Map<string, unknown>(Object.entries(initial));
    on('state.get', (_api, e) => {
        const key = (e as unknown as StateWrite).key;
        return { value: { value: held.get(key), version: 1 } };
    });
    on('state.set', (_api, e) => {
        const write = e as unknown as StateWrite;
        held.set(write.key, write.value);
        writes.push(write);
        return { value: { isSet: true, version: 1 } };
    });
    return writes;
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

async function append($: Engine, input: SessionAppendInput): Promise<unknown> {
    return await (
        $.session as unknown as {
            append: (e: SessionAppendInput) => Promise<unknown>;
        }
    ).append(input);
}

function last(writes: StateWrite[], key: string): unknown {
    return writes.filter((w) => w.key === key).at(-1)?.value;
}

const RUNNING = { step: { phase: 'writing' } };

describe('collectAppend', () => {
    test('a main reply row during a step joins the pending list', async ($, on) => {
        const writes = stubState(on, { ...RUNNING, pendingRows: ['r0'] });
        await append($, row('r1'));
        expect(last(writes, 'pendingRows')).toEqual(['r0', 'r1']);
    });

    test('a main reply row with no step joins the newest main reply', async ($, on) => {
        const replies = [
            reply('0:1', null),
            reply('0:2', null),
            reply('a:1', 'a'),
        ];
        const writes = stubState(on, { step: { phase: 'idle' }, replies });
        await append($, row('r1'));
        const list = last(writes, 'replies') as ReplyStats[];
        expect(list[0]?.rows).toEqual([]);
        expect(list[1]?.rows).toEqual(['r1']);
        expect(list[2]?.rows).toEqual([]);
        expect(writes.some((w) => w.key === 'pendingRows')).toBe(false);
    });

    test('other rows are ignored', async ($, on) => {
        const writes = stubState(on, RUNNING);
        const user = { message: { type: 'user', role: 'user', content: [] } };
        const tool = { door: 'tool-result' };
        const notice = { message: { type: 'system', content: [] } };
        const attach = { message: { type: 'attachment', content: [] } };
        await append($, row('u1', user as Partial<SessionAppendInput>));
        await append($, row('t1', tool as Partial<SessionAppendInput>));
        await append($, row('n1', notice as Partial<SessionAppendInput>));
        await append($, row('a1', attach as Partial<SessionAppendInput>));
        await append($, row('s1', { agentId: 'agent-1' }));
        expect(writes.filter((w) => w.key === 'pendingRows')).toEqual([]);
        expect(writes.filter((w) => w.key === 'replies')).toEqual([]);
    });

    test('the 21st pending id drops the oldest', async ($, on) => {
        const ids = Array.from({ length: 20 }, (_, i) => `r${String(i)}`);
        const writes = stubState(on, { ...RUNNING, pendingRows: ids });
        await append($, row('r20'));
        const pending = last(writes, 'pendingRows') as string[];
        expect(pending).toHaveLength(20);
        expect(pending[0]).toBe('r1');
        expect(pending.at(-1)).toBe('r20');
    });

    test('the row reaches the engine unchanged, even when state throws', async ($, on) => {
        on('state.get', () => {
            throw new Error('state read failed');
        });
        on('state.set', () => {
            throw new Error('state write failed');
        });
        const input = row('r1');
        const seen: SessionAppendInput[] = [];
        on('session.append', (_api, e, next) => {
            seen.push(e);
            return next(e);
        });
        await append($, input);
        expect(seen.at(-1)).toEqual(input);
    });
});
