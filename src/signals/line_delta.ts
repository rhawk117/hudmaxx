/**
 * Line delta: how many lines an Edit or Write call adds and removes, read from
 * the call's input. The engine reports no line counts, so the figure is an
 * estimate of this session's edits. Pure; any other tool or a malformed input
 * counts as zero.
 */
import { TOOL } from './tool_names';

export interface LineDelta {
    added: number;
    removed: number;
}

function countLines(text: unknown): number {
    if (typeof text !== 'string' || text === '') {
        return 0;
    }
    const lines = text.split('\n');
    if (lines.at(-1) === '') {
        return lines.length - 1;
    }
    return lines.length;
}

export function lineDelta(tool: string, input: unknown): LineDelta {
    if (typeof input !== 'object' || input === null) {
        return { added: 0, removed: 0 };
    }
    const fields = input as Record<string, unknown>;
    if (tool === TOOL.edit) {
        return {
            added: countLines(fields.new_string),
            removed: countLines(fields.old_string),
        };
    }
    if (tool === TOOL.write) {
        return { added: countLines(fields.content), removed: 0 };
    }
    return { added: 0, removed: 0 };
}
