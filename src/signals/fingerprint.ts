/**
 * Tool-call fingerprints and loop detection. A fingerprint is a short hash of
 * the tool name plus its input serialized with object keys sorted at every
 * depth, so key order never changes it. The Bash description is a label, not
 * part of what the call does, so it is left out for Bash only. The hash
 * carries a fixed letter prefix so a fingerprint is never all digits: an
 * object lists all-digit keys first, which would reorder a record keyed by it.
 */
import { TOOL } from './tool_names';

export interface LoopFact {
    tool: string;
    count: number;
}

const FNV_OFFSET_BASIS = 2_166_136_261;
const FNV_PRIME = 16_777_619;
const HEX_RADIX = 16;
const HEX_WIDTH = 8;
const PREFIX = 'f';

export const MERMAID_LANGUAGE = 'mermaid';

function stableStringify(value: unknown): string {
    if (Array.isArray(value)) {
        return `[${value.map((item) => stableStringify(item)).join(',')}]`;
    }
    if (typeof value === 'object' && value !== null) {
        const record = value as Record<string, unknown>;
        const members = Object.keys(record)
            .sort()
            .map(
                (key) =>
                    `${JSON.stringify(key)}:${stableStringify(record[key])}`,
            );
        return `{${members.join(',')}}`;
    }
    if (value === undefined) {
        return 'null';
    }
    return JSON.stringify(value);
}

function fnv1a(text: string): string {
    let hash = FNV_OFFSET_BASIS;
    for (let index = 0; index < text.length; index += 1) {
        hash = Math.imul(hash ^ text.charCodeAt(index), FNV_PRIME) >>> 0;
    }
    return PREFIX + hash.toString(HEX_RADIX).padStart(HEX_WIDTH, '0');
}

function withoutBashDescription(tool: string, input: unknown): unknown {
    if (tool !== TOOL.bash) {
        return input;
    }
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
        return input;
    }
    const rest = { ...(input as Record<string, unknown>) };
    delete rest.description;
    return rest;
}

export function fingerprint(tool: string, input: unknown): string {
    const effective = withoutBashDescription(tool, input);
    return fnv1a(`${tool}\n${stableStringify(effective)}`);
}

export function mermaidKey(source: string): string {
    return fingerprint(MERMAID_LANGUAGE, source);
}

export function countFingerprint(
    counts: Readonly<Record<string, number>>,
    print: string,
): Record<string, number> {
    return { ...counts, [print]: (counts[print] ?? 0) + 1 };
}

export function detectLoop(
    count: number,
    tool: string,
    repeatCount: number,
): LoopFact | null {
    if (count < repeatCount) {
        return null;
    }
    return { tool, count };
}
