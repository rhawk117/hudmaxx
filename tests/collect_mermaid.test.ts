/**
 * Mermaid collector: a failed built-in render is answered by the mmdflux
 * binary and cached; a missing binary caches nothing and fails nothing. The
 * core runs against in-memory deps with a stand-in process runner, since the
 * real binary is not installed.
 */
import type { Args } from 'claude-code';
import { describe, expect, test } from 'claude-code/testing';

import type { Processes } from '../src/adapter/process';
import { MAX_DIAGRAMS } from '../src/adapter/state';
import {
    mermaidBlocks,
    recordMermaidWith,
} from '../src/signals/collect_mermaid';
import { mermaidKey } from '../src/signals/fingerprint';
import { createFakeDeps } from './support/fake_deps';
import type { FakeDeps } from './support/fake_deps';

const BAD = 'not a diagram';
const GOOD = 'graph TD\n  A --> B';
const FENCE = '```';
const TURN_BUDGET_MS = 4000;
const NOT_FOUND = 127;
// NOTE:: its hash, without the letter prefix, is all digits (89779880)
const DIGIT_SOURCE = `${BAD} 12`;

type Run = 'diagram' | 'fail' | 'slow' | 'throw';

function reply(...sources: string[]): string {
    return sources.map((s) => `${FENCE}mermaid\n${s}\n${FENCE}`).join('\n\n');
}

interface Seen {
    deps: FakeDeps;
    cache: () => Promise<Record<string, string>>;
    runs: () => number;
    stdins: () => string[];
    elapsed: () => number;
}

type RunReply = Awaited<ReturnType<Processes['run']>>;

/** What the stand-in binary answers; the adapter answers null for a command that cannot start. */
function answer(run: Run): RunReply {
    if (run === 'throw') {
        return null;
    }
    const isFailure = run === 'fail' || run === 'slow';
    return {
        code: isFailure ? NOT_FOUND : 0,
        stdout: isFailure ? '' : 'DIAGRAM',
    };
}

function stub(run: Run): Seen {
    let runs = 0;
    let now = 0;
    const stdins: string[] = [];
    const deps = createFakeDeps({ now });
    const process: Processes = {
        run: (_command, _args, init) => {
            runs += 1;
            stdins.push(init?.stdin ?? '');
            // NOTE:: a slow run spends its whole timeout on the fake clock
            if (run === 'slow') {
                now += init?.timeoutMs ?? Infinity;
                deps.setTime(now);
            }
            return Promise.resolve(answer(run));
        },
    };
    deps.process = process;
    return {
        deps,
        cache: () => deps.state.mermaid.get(),
        runs: () => runs,
        stdins: () => stdins,
        elapsed: () => now,
    };
}

async function complete(deps: FakeDeps, answer: string): Promise<void> {
    const e: Args<'turn.complete'> = {
        answer,
        durationMs: 1,
        isAborted: false,
        turnId: 't1',
        reason: 'answer',
    };
    await recordMermaidWith(deps, e);
}

describe('mermaidBlocks', () => {
    test('returns only closed mermaid fences', () => {
        const text = `intro\n${reply(GOOD)}\n${FENCE}mermaid\nopen`;
        expect(mermaidBlocks(text)).toEqual([GOOD]);
    });
});

describe('collectMermaid', () => {
    test('caches the binary diagram of a block the built-in renderer fails', async () => {
        const seen = stub('diagram');
        await complete(seen.deps, reply(BAD));
        expect((await seen.cache())[mermaidKey(BAD)]).toBe('DIAGRAM');
        expect(seen.stdins()).toEqual([BAD]);
    });

    test('does not run the binary for a block the built-in renderer draws', async () => {
        const seen = stub('diagram');
        await complete(seen.deps, reply(GOOD));
        expect(seen.runs()).toBe(0);
    });

    test('caches nothing on a non-zero exit', async () => {
        const seen = stub('fail');
        await complete(seen.deps, reply(BAD));
        expect(await seen.cache()).toEqual({});
    });

    test('caches nothing and fails nothing when the run throws', async () => {
        const seen = stub('throw');
        await complete(seen.deps, reply(BAD));
        expect(await seen.cache()).toEqual({});
    });

    test('keeps at most the cache limit', async () => {
        const seen = stub('diagram');
        const sources = Array.from(
            { length: MAX_DIAGRAMS + 2 },
            (_v, i) => `${BAD} ${String(i)}`,
        );
        await complete(seen.deps, reply(...sources));
        expect(Object.keys(await seen.cache())).toHaveLength(MAX_DIAGRAMS);
    });

    test('drops the oldest entry, even when a key would be all digits', async () => {
        const seen = stub('diagram');
        const sources = Array.from(
            { length: MAX_DIAGRAMS + 1 },
            (_v, i) => `${BAD} ${String(i)}`,
        );
        await complete(seen.deps, reply(...sources));
        const keys = Object.keys(await seen.cache());
        expect(keys).not.toContain(mermaidKey(sources[0] ?? ''));
        expect(keys).toContain(mermaidKey(sources[MAX_DIAGRAMS] ?? ''));
        expect(keys).toContain(mermaidKey(DIGIT_SOURCE));
    });

    test('spends at most four seconds on the binary in one turn', async () => {
        const seen = stub('slow');
        await complete(seen.deps, reply(BAD, `${BAD} two`));
        expect(seen.runs()).toBe(1);
        expect(seen.elapsed()).toBeLessThanOrEqual(TURN_BUDGET_MS);
    });

    test('never builds a key from digits alone', () => {
        expect(mermaidKey(DIGIT_SOURCE)).toMatch(/^[a-z]/);
    });
});
