/**
 * Mermaid collector: when a turn completes, every closed mermaid block of the
 * reply that the built-in renderer cannot draw is handed to the mmdflux
 * binary, and its diagram is cached in state. Nothing here draws.
 */
import type { Args, EngineInterface } from 'claude-code';

import { createProcesses } from '../adapter/process';
import type { Processes } from '../adapter/process';
import { createState } from '../adapter/state';
import type { HudState as State } from '../adapter/state';
import { renderMermaid } from '../render/mermaid';
import { MERMAID_LANGUAGE, mermaidKey } from './fingerprint';

export const MERMAID_CACHE_LIMIT = 20;

const MMDFLUX_COMMAND = 'mmdflux';
const MMDFLUX_TIMEOUT_MS = 5000;
const FENCE = '```';

export interface MermaidDeps {
    state: State;
    processes: Processes;
}

function createDeps($: EngineInterface): MermaidDeps {
    return {
        state: createState($),
        processes: createProcesses($),
    };
}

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
): Promise<string | null> {
    const result = await processes.run(MMDFLUX_COMMAND, [], {
        stdin: source,
        timeoutMs: MMDFLUX_TIMEOUT_MS,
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
    const kept = keys.slice(Math.max(0, keys.length - MERMAID_CACHE_LIMIT));
    return Object.fromEntries(kept.map((key) => [key, cache[key] ?? '']));
}

export async function recordMermaid(
    $: EngineInterface,
    e: Args<'turn.complete'>,
): Promise<void> {
    if (e.agentId !== undefined) {
        return;
    }
    try {
        const { state, processes } = createDeps($);
        const cache = await state.mermaid.get();
        for (const source of mermaidBlocks(e.answer)) {
            const key = mermaidKey(source);
            if (cache[key] !== undefined || renderMermaid(source) !== null) {
                continue;
            }
            const diagram = await runMmdflux(processes, source);
            if (diagram !== null) {
                await state.mermaid.update((current) =>
                    capCache({ ...current, [key]: diagram }),
                );
            }
        }
    } catch {
        // NOTE:: a collector that throws must never break a turn.
    }
}
