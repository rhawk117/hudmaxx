/**
 * Mermaid collector: when a turn completes, every closed mermaid block of the
 * reply that the built-in renderer cannot draw is handed to the mmdflux
 * binary, and its diagram is cached in state. Nothing here draws.
 */
import type { Args, EngineInterface } from 'claude-code';

import { createDeps } from '../adapter/deps';
import type { Deps } from '../adapter/deps';
import type { Processes } from '../adapter/process';
import { MAX_DIAGRAMS } from '../adapter/state';
import { renderMermaid } from '../render/mermaid';
import { MERMAID_LANGUAGE, mermaidKey } from './fingerprint';

const MMDFLUX_COMMAND = 'mmdflux';
const MMDFLUX_TIMEOUT_MS = 4000;
const TURN_BUDGET_MS = 4000;
const FENCE = '```';

export type MermaidDeps = Pick<Deps, 'state' | 'process' | 'clock'>;

function opensMermaid(line: string): boolean {
    const trimmed = line.trim();
    if (!trimmed.startsWith(FENCE)) {
        return false;
    }
    return (
        trimmed.slice(FENCE.length).trim().toLowerCase() === MERMAID_LANGUAGE
    );
}

export function mermaidBlocks(text: string): string[] {
    const blocks: string[] = [];
    let current: string[] | null = null;
    for (const line of text.split('\n')) {
        if (current === null) {
            if (opensMermaid(line)) {
                current = [];
            }
        } else if (line.trim().startsWith(FENCE)) {
            blocks.push(current.join('\n'));
            current = null;
        } else {
            current.push(line);
        }
    }
    return blocks;
}

async function runMmdflux(
    processes: Processes,
    source: string,
    timeoutMs: number,
): Promise<string | null> {
    const result = await processes.run(MMDFLUX_COMMAND, [], {
        stdin: source,
        timeoutMs,
    });
    if (result?.code !== 0) {
        return null;
    }
    if (result.stdout.trim().length === 0) {
        return null;
    }
    return result.stdout;
}

function capCache(cache: Record<string, string>): Record<string, string> {
    const keys = Object.keys(cache);
    const kept = keys.slice(Math.max(0, keys.length - MAX_DIAGRAMS));
    return Object.fromEntries(kept.map((key) => [key, cache[key] ?? '']));
}

export async function recordMermaidWith(
    deps: MermaidDeps,
    e: Args<'turn.complete'>,
): Promise<void> {
    if (e.agentId !== undefined) {
        return;
    }
    const { state, process, clock } = deps;
    const startedAt = await clock.now();
    const cache = await state.mermaid.get();
    for (const source of mermaidBlocks(e.answer)) {
        const key = mermaidKey(source);
        if (cache[key] !== undefined || renderMermaid(source) !== null) {
            continue;
        }
        const remaining = TURN_BUDGET_MS - ((await clock.now()) - startedAt);
        if (remaining <= 0) {
            return;
        }
        const timeoutMs = Math.min(MMDFLUX_TIMEOUT_MS, remaining);
        const diagram = await runMmdflux(process, source, timeoutMs);
        if (diagram !== null) {
            await state.mermaid.update((current) =>
                capCache({ ...current, [key]: diagram }),
            );
        }
    }
}

export async function recordMermaid(
    $: EngineInterface,
    e: Args<'turn.complete'>,
): Promise<void> {
    await recordMermaidWith(createDeps($), e);
}
