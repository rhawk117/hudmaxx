/**
 * Mermaid collector: a failed built-in render is answered by the mmdflux
 * binary and cached; a missing binary caches nothing and fails nothing. The
 * real binary is not installed, so the process run is stubbed.
 */
import type { On, ProcessRunResult } from 'claude-code';
import type { Engine } from 'claude-code/testing';
import { describe, expect, test } from 'claude-code/testing';

import { MAX_DIAGRAMS } from '../src/adapter/state';
import { mermaidBlocks } from '../src/signals/collect_mermaid';
import { mermaidKey } from '../src/signals/fingerprint';

const BAD = 'not a diagram';
const GOOD = 'graph TD\n  A --> B';
const FENCE = '```';
const TURN_BUDGET_MS = 4000;
// NOTE:: its hash, without the letter prefix, is all digits (89779880)
const DIGIT_SOURCE = `${BAD} 12`;

interface Write {
    key: string;
    value: unknown;
}

type Run = 'diagram' | 'fail' | 'slow' | 'throw';

function reply(...sources: string[]): string {
    return sources.map((s) => `${FENCE}mermaid\n${s}\n${FENCE}`).join('\n\n');
}

function answer(run: Run): ProcessRunResult {
    const isFailure = run === 'fail' || run === 'slow';
    return {
        exitCode: isFailure ? 127 : 0,
        stdout: isFailure ? '' : 'DIAGRAM',
        stderr: '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
    };
}

function stub(
    on: On,
    run: Run,
): {
    cache: () => Record<string, string>;
    runs: () => number;
    stdins: () => string[];
    elapsed: () => number;
} {
    let cache: Record<string, string> = {};
    let runs = 0;
    let now = 0;
    // NOTE:: a slow run spends its whole timeout on the stubbed clock
    on('clock.now', () => ({ value: now }));
    const stdins: string[] = [];
    on('turn.complete', () => ({ text: '' }));
    on('process.run', (_api, e) => {
        runs += 1;
        stdins.push(e.init?.stdin ?? '');
        if (run === 'slow') {
            now += e.init?.timeoutMs ?? Infinity;
        }
        if (run === 'throw') {
            throw new Error('spawn mmdflux ENOENT');
        }
        return { value: answer(run) };
    });
    on('state.get', (_api, e) => {
        const held =
            (e as unknown as Write).key === 'mermaid' ? cache : undefined;
        return { value: { value: held, version: 1 } };
    });
    on('state.set', (_api, e) => {
        const write = e as unknown as Write;
        if (write.key === 'mermaid') {
            cache = write.value as Record<string, string>;
        }
        return { value: { isSet: true, version: 1 } };
    });
    return {
        cache: () => cache,
        runs: () => runs,
        stdins: () => stdins,
        elapsed: () => now,
    };
}

async function complete($: Engine, answer: string): Promise<void> {
    await $.turn.complete({
        answer,
        durationMs: 1,
        isAborted: false,
        turnId: 't1',
        reason: 'answer',
    });
}

describe('mermaidBlocks', () => {
    test('returns only closed mermaid fences', () => {
        const text = `intro\n${reply(GOOD)}\n${FENCE}mermaid\nopen`;
        expect(mermaidBlocks(text)).toEqual([GOOD]);
    });
});

describe('collectMermaid', () => {
    test('caches the binary diagram of a block the built-in renderer fails', async ($, on) => {
        const seen = stub(on, 'diagram');
        await complete($, reply(BAD));
        expect(seen.cache()[mermaidKey(BAD)]).toBe('DIAGRAM');
        expect(seen.stdins()).toEqual([BAD]);
    });

    test('does not run the binary for a block the built-in renderer draws', async ($, on) => {
        const seen = stub(on, 'diagram');
        await complete($, reply(GOOD));
        expect(seen.runs()).toBe(0);
    });

    test('caches nothing on a non-zero exit', async ($, on) => {
        const seen = stub(on, 'fail');
        await complete($, reply(BAD));
        expect(seen.cache()).toEqual({});
    });

    test('caches nothing and fails nothing when the run throws', async ($, on) => {
        const seen = stub(on, 'throw');
        await complete($, reply(BAD));
        expect(seen.cache()).toEqual({});
    });

    test('keeps at most the cache limit', async ($, on) => {
        const seen = stub(on, 'diagram');
        const sources = Array.from(
            { length: MAX_DIAGRAMS + 2 },
            (_v, i) => `${BAD} ${String(i)}`,
        );
        await complete($, reply(...sources));
        expect(Object.keys(seen.cache())).toHaveLength(MAX_DIAGRAMS);
    });

    test('drops the oldest entry, even when a key would be all digits', async ($, on) => {
        const seen = stub(on, 'diagram');
        const sources = Array.from(
            { length: MAX_DIAGRAMS + 1 },
            (_v, i) => `${BAD} ${String(i)}`,
        );
        await complete($, reply(...sources));
        const keys = Object.keys(seen.cache());
        expect(keys).not.toContain(mermaidKey(sources[0] ?? ''));
        expect(keys).toContain(mermaidKey(sources[MAX_DIAGRAMS] ?? ''));
        expect(keys).toContain(mermaidKey(DIGIT_SOURCE));
    });

    test('spends at most four seconds on the binary in one turn', async ($, on) => {
        const seen = stub(on, 'slow');
        await complete($, reply(BAD, `${BAD} two`));
        expect(seen.runs()).toBe(1);
        expect(seen.elapsed()).toBeLessThanOrEqual(TURN_BUDGET_MS);
    });

    test('never builds a key from digits alone', () => {
        expect(mermaidKey(DIGIT_SOURCE)).toMatch(/^[a-z]/);
    });
});
