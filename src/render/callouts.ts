/**
 * Callout splitting: cuts a reply text into prose parts and note or warning
 * callouts. A callout is a block quote whose first line is "> [!NOTE]" or
 * "> [!WARNING]" and that runs on over the following lines starting with ">".
 * Markers inside fenced code blocks are ignored. Pure: no I/O.
 */
export type CalloutKind = 'note' | 'warning';

export interface ReplyPart {
    kind: 'prose' | CalloutKind;
    text: string;
}

const MARKER = /^>\s*\[!(note|warning)\]\s*(.*)$/i;
const FENCE = /^\s*(```|~~~)/;
const QUOTE = /^>\s?(.*)$/;

function markerOf(line: string): { kind: CalloutKind; rest: string } | null {
    const match = MARKER.exec(line);
    if (match === null) {
        return null;
    }
    const kind = match[1]?.toLowerCase() === 'note' ? 'note' : 'warning';
    return { kind, rest: match[2] ?? '' };
}

function pushProse(parts: ReplyPart[], lines: string[]): void {
    if (lines.length > 0) {
        parts.push({ kind: 'prose', text: lines.join('\n') });
    }
}

function quoteBody(lines: string[], start: number, first: string): string[] {
    const body: string[] = first === '' ? [] : [first];
    let index = start;
    while (index < lines.length && (lines[index] ?? '').startsWith('>')) {
        body.push(QUOTE.exec(lines[index] ?? '')?.[1] ?? '');
        index += 1;
    }
    return body;
}

function outsideFence(lines: string[]): boolean[] {
    const flags: boolean[] = [];
    let inFence = false;
    for (const line of lines) {
        flags.push(!inFence);
        if (FENCE.test(line)) {
            inFence = !inFence;
        }
    }
    return flags;
}

function pushCallout(parts: ReplyPart[], kind: CalloutKind, body: string[]) {
    parts.push({ kind, text: body.join('\n') });
}

export function splitCallouts(text: string): ReplyPart[] {
    const lines = text.split('\n');
    const parts: ReplyPart[] = [];
    let prose: string[] = [];
    const open = outsideFence(lines);
    let index = 0;
    while (index < lines.length) {
        const line = lines[index] ?? '';
        const marker = open[index] === true ? markerOf(line) : null;
        index += 1;
        if (marker === null) {
            prose.push(line);
            continue;
        }
        const body = quoteBody(lines, index, marker.rest);
        index += marker.rest === '' ? body.length : body.length - 1;
        pushProse(parts, prose);
        prose = [];
        pushCallout(parts, marker.kind, body);
    }
    if (parts.length === 0) {
        return [{ kind: 'prose', text }];
    }
    pushProse(parts, prose);
    return parts;
}
