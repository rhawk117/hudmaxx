/**
 * One-line summary of a tool call: the target it acts on and the first line
 * of what it returned. Pure; inputs arrive as unknown and are narrowed.
 */
import { displayWidth, truncate } from '../render/width';
import { TOOL } from './tool_names';

type Fields = Readonly<Record<string, unknown>>;

const FILE_TOOLS: ReadonlySet<string> = new Set([
    TOOL.read,
    TOOL.edit,
    TOOL.write,
    TOOL.notebookEdit,
]);
const PATTERN_TOOLS: ReadonlySet<string> = new Set([TOOL.grep, TOOL.glob]);
const ADDRESS_TOOLS: ReadonlySet<string> = new Set([
    TOOL.webFetch,
    TOOL.webSearch,
]);
const MCP_PREFIX = 'mcp__';
const MCP_SEPARATOR = '__';
const LEADING_CD =
    /^\s*cd\s+(?:'[^']*'|"[^"]*"|[^\s&;|'"]+)\s*&&\s*(\S[\s\S]*)$/;

function isFields(value: unknown): value is Fields {
    return typeof value === 'object' && value !== null;
}

function field(input: unknown, keys: readonly string[]): string {
    if (!isFields(input)) {
        return '';
    }
    for (const key of keys) {
        const value = input[key];
        if (typeof value === 'string') {
            return value;
        }
    }
    return '';
}

function firstLine(text: string): string {
    const line = text.split('\n').find((candidate) => candidate.trim() !== '');
    return line === undefined ? '' : line.trim();
}

function withoutLeadingCd(command: string): string {
    const match = LEADING_CD.exec(command);
    return match?.[1] ?? command;
}

function rawTarget(tool: string, input: unknown): string {
    if (FILE_TOOLS.has(tool)) {
        return field(input, ['file_path', 'notebook_path', 'path']);
    }
    if (tool === TOOL.bash) {
        return firstLine(withoutLeadingCd(field(input, ['command'])));
    }
    if (PATTERN_TOOLS.has(tool)) {
        return field(input, ['pattern']);
    }
    if (ADDRESS_TOOLS.has(tool)) {
        return field(input, ['url', 'query']);
    }
    if (tool === TOOL.agent) {
        return field(input, ['description']);
    }
    if (tool.startsWith(MCP_PREFIX)) {
        return tool.slice(
            tool.lastIndexOf(MCP_SEPARATOR) + MCP_SEPARATOR.length,
        );
    }
    return '';
}

export function toolTarget(
    tool: string,
    input: unknown,
    columns: number,
): string {
    return truncate(rawTarget(tool, input), columns);
}

function outputText(output: unknown): string {
    if (typeof output === 'string') {
        return output;
    }
    return field(output, ['text']);
}

export function toolResult(output: unknown, columns: number): string {
    if (!Number.isFinite(columns) || columns <= 0) {
        return '';
    }
    const text = outputText(output);
    const lines = text.split('\n').filter((line) => line.trim() !== '');
    const first = (lines[0] ?? '').trim();
    if (lines.length <= 1) {
        return truncate(first, columns);
    }
    const suffix = ` (${String(lines.length)} lines)`;
    const room = columns - displayWidth(suffix);
    if (room < 1) {
        return truncate(first, columns);
    }
    return `${truncate(first, room)}${suffix}`;
}
