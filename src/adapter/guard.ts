/**
 * Failure guard: the one place a collector failure is swallowed. A hook never
 * lets a collector break the engine's event, and the failure leaves one line
 * in the debug log naming the collector.
 */
import type { EngineInterface } from 'claude-code';

import { createUi } from './ui';

export function describeFailure(error: unknown): string {
    if (error instanceof Error) {
        return error.message;
    }
    return String(error);
}

export async function guarded<T>(
    $: Pick<EngineInterface, 'ui'>,
    name: string,
    work: () => Promise<T>,
): Promise<T | null> {
    try {
        return await work();
    } catch (error) {
        try {
            createUi($).log(`hudmaxx ${name}: ${describeFailure(error)}`);
        } catch {
            // NOTE:: a failing log call must not escape the guard
        }
        return null;
    }
}
