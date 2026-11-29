/**
 * Session and clock adapters: usage, version and model id read through the
 * session adapter, and the clock adapter's time and timers follow a mocked
 * clock. The test kit's $ answers only for hooks of the module under test, so
 * both adapters are driven through stand-ins for the API object.
 */
import type { EngineInterface, SessionUsage } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import { createClock } from '../src/adapter/clock';
import { createSession } from '../src/adapter/session';

const START = 1_000_000;
const SECOND = 1000;
const MODEL_ID = 'claude-test-model';
const SESSION_ID = 'session-test-id';

interface Timer {
    due: number;
    period: number | null;
    fn: () => void;
    isCancelled: boolean;
}

interface MockedClock {
    host: Pick<EngineInterface, 'clock'>;
    advance: (ms: number) => void;
}

function mockClock(): MockedClock {
    let current = START;
    const timers: Timer[] = [];

    function schedule(ms: number, fn: () => void, period: number | null) {
        const timer: Timer = {
            due: current + ms,
            period,
            fn,
            isCancelled: false,
        };
        timers.push(timer);
        return {
            cancel: () => {
                timer.isCancelled = true;
            },
        };
    }

    function advance(ms: number): void {
        const target = current + ms;
        for (const timer of timers) {
            while (!timer.isCancelled && timer.due <= target) {
                current = timer.due;
                timer.fn();
                if (timer.period === null) {
                    timer.isCancelled = true;
                } else {
                    timer.due += timer.period;
                }
            }
        }
        current = target;
    }

    const clock = {
        now: () => Promise.resolve(current),
        after: (ms: number, fn: () => void) => schedule(ms, fn, null),
        every: (ms: number, fn: () => void) => schedule(ms, fn, ms),
    };
    // NOTE:: the stand-in implements only the three clock members the adapter calls.
    return {
        host: { clock } as unknown as Pick<EngineInterface, 'clock'>,
        advance,
    };
}

describe('createSession', () => {
    test('reads id, usage, version and model id', async () => {
        const usage = {
            startedAt: START,
            context: { tokens: 10, window: 100, percent: 10 },
            rateLimits: [],
        } as unknown as SessionUsage;
        const session = {
            id: () => Promise.resolve(SESSION_ID),
            usage: () => Promise.resolve(usage),
            version: () => Promise.resolve({ version: '2.1.332' }),
            model: () => Promise.resolve(MODEL_ID),
        };
        // NOTE:: the stand-in implements only the session members the adapter calls.
        const adapter = createSession({
            session,
        } as unknown as Pick<EngineInterface, 'session'>);

        const id = await adapter.id();
        const read = await adapter.usage();
        const version = await adapter.version();
        const model = await adapter.model();

        expect(id).toBe(SESSION_ID);
        expect(read.startedAt).toBe(START);
        expect(read.context.tokens).toBe(10);
        expect(version.version).toBe('2.1.332');
        expect(model).toBe(MODEL_ID);
    });
});

describe('createClock', () => {
    test('now follows the mocked clock', async () => {
        const mocked = mockClock();
        const adapter = createClock(mocked.host);

        expect(await adapter.now()).toBe(START);
        mocked.advance(SECOND);
        expect(await adapter.now()).toBe(START + SECOND);
    });

    test('every fires per period until cancelled', () => {
        const mocked = mockClock();
        const adapter = createClock(mocked.host);
        let fired = 0;

        const { every } = adapter;
        const cancel = every(SECOND, () => {
            fired += 1;
        });
        mocked.advance(3 * SECOND);
        expect(fired).toBe(3);

        cancel();
        mocked.advance(3 * SECOND);
        expect(fired).toBe(3);
    });

    test('after fires once and not when cancelled', () => {
        const mocked = mockClock();
        const adapter = createClock(mocked.host);
        let fired = 0;
        let cancelled = 0;

        adapter.after(SECOND, () => {
            fired += 1;
        });
        const cancel = adapter.after(SECOND, () => {
            cancelled += 1;
        });
        cancel();
        mocked.advance(2 * SECOND);

        expect(fired).toBe(1);
        expect(cancelled).toBe(0);
    });
});
