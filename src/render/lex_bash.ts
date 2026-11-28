/**
 * Bash lexer: one forward scan that splits a command line into spans, each
 * with one syntax role. Joining the span texts gives back the input exactly.
 * It holds no I/O and no regex over the whole input, so cost is linear.
 */
import type { SyntaxRole } from '../palette/themes';

export type SpanRole = SyntaxRole | 'plain';

export interface Span {
    role: SpanRole;
    text: string;
}

interface Heredoc {
    delimiter: string;
    stripTabs: boolean;
}

type Mode = 'command' | 'args' | 'target';

interface LexState {
    src: string;
    pos: number;
    spans: Span[];
    mode: Mode;
    afterFor: boolean;
    inDouble: boolean;
    assignPending: boolean;
    heredocNext: boolean;
    pending: Heredoc[];
    stripTabs: boolean;
}

const BLANKS = new Set([' ', '\t', '\r']);
const OPERATORS = new Set(['|', '&', ';', '<', '>', '(', ')', '`']);
const WORD_STOPS = new Set([...BLANKS, ...OPERATORS, '\n', "'", '"', '$']);
const DIGITS = new Set('0123456789');
const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_';
const NAME_CHARS = new Set(`${LETTERS}0123456789`);
const NAME_STARTS = new Set(LETTERS);
const SPECIAL_PARAMS = new Set('?@*#$!-');
const PAIR = 2;
const CHAINING = new Set('if then elif else while until do'.split(' '));
const BINDING = new Set(['for', 'select', 'case']);
const CLOSING = new Set(['done', 'fi', 'esac', 'function']);

function emit(state: LexState, role: SpanRole, end: number): void {
    const stop = Math.min(end, state.src.length);
    if (stop <= state.pos) {
        return;
    }
    state.spans.push({ role, text: state.src.slice(state.pos, stop) });
    state.pos = stop;
}

function settle(state: LexState): void {
    if (state.assignPending) {
        state.assignPending = false;
        return;
    }
    state.mode = 'args';
}

function scanWhile(
    src: string,
    from: number,
    set: ReadonlySet<string>,
): number {
    let end = from;
    while (set.has(src.charAt(end))) {
        end++;
    }
    return end;
}

function indexOrEnd(src: string, needle: string, from: number): number {
    const found = src.indexOf(needle, from);
    return found === -1 ? src.length : found;
}

function isDigits(text: string): boolean {
    return text.length > 0 && scanWhile(text, 0, DIGITS) === text.length;
}

function isAssignment(text: string): boolean {
    const eq = text.indexOf('=');
    if (eq < 1 || !NAME_STARTS.has(text.charAt(0))) {
        return false;
    }
    return scanWhile(text, 0, NAME_CHARS) >= eq;
}

function isFlag(text: string): boolean {
    if (text.length < PAIR || !text.startsWith('-')) {
        return false;
    }
    return !DIGITS.has(text.charAt(1));
}

function consumeBody(state: LexState, heredoc: Heredoc): void {
    const src = state.src;
    let cursor = state.pos;
    while (cursor < src.length) {
        const stop = indexOrEnd(src, '\n', cursor);
        const line = src.slice(cursor, stop);
        cursor = Math.min(stop + 1, src.length);
        const candidate = heredoc.stripTabs ? line.replace(/^\t+/, '') : line;
        if (candidate === heredoc.delimiter) {
            break;
        }
    }
    emit(state, 'string', cursor);
}

function lexNewline(state: LexState): void {
    emit(state, 'plain', state.pos + 1);
    state.mode = 'command';
    state.afterFor = false;
    state.heredocNext = false;
    for (const heredoc of state.pending) {
        consumeBody(state, heredoc);
    }
    state.pending = [];
}

function dollarEnd(src: string, pos: number): number {
    const next = src.charAt(pos + 1);
    if (next === '{') {
        return Math.min(indexOrEnd(src, '}', pos + PAIR) + 1, src.length);
    }
    if (NAME_STARTS.has(next)) {
        return scanWhile(src, pos + PAIR, NAME_CHARS);
    }
    if (DIGITS.has(next) || SPECIAL_PARAMS.has(next)) {
        return pos + PAIR;
    }
    return pos;
}

function lexDollar(state: LexState): void {
    if (state.src.charAt(state.pos + 1) === '(') {
        emit(state, 'operator', state.pos + PAIR);
        state.mode = 'command';
        return;
    }
    settle(state);
    const end = dollarEnd(state.src, state.pos);
    emit(
        state,
        end === state.pos ? 'plain' : 'variable',
        Math.max(end, state.pos + 1),
    );
}

function lexDoubleChunk(state: LexState, from: number): void {
    const src = state.src;
    let i = from;
    while (i < src.length) {
        const char = src.charAt(i);
        if (char === '"') {
            state.inDouble = false;
            emit(state, 'string', i + 1);
            return;
        }
        if (char === '$' && dollarEnd(src, i) > i) {
            emitDollarPiece(state, i);
            return;
        }
        i += char === '\\' ? PAIR : 1;
    }
    state.inDouble = false;
    emit(state, 'string', src.length);
}

function emitDollarPiece(state: LexState, at: number): void {
    if (at > state.pos) {
        emit(state, 'string', at);
        return;
    }
    emit(state, 'variable', dollarEnd(state.src, at));
}

function operatorEnd(src: string, from: number): number {
    const end = scanWhile(src, from, OPERATORS);
    const text = src.slice(from, end);
    if (
        text.endsWith('<<') &&
        !text.endsWith('<<<') &&
        src.charAt(end) === '-'
    ) {
        return end + 1;
    }
    return end;
}

function lexOperator(state: LexState): void {
    const end = operatorEnd(state.src, state.pos);
    const text = state.src.slice(state.pos, end);
    emit(state, 'operator', end);
    state.afterFor = false;
    if (text === '<<' || text === '<<-') {
        state.heredocNext = true;
        state.stripTabs = text === '<<-';
        state.mode = 'target';
    } else if (text.endsWith('(')) {
        state.mode = 'command';
    } else if (text.includes('<') || text.includes('>')) {
        state.mode = 'target';
    } else {
        state.mode = text.endsWith(')') ? 'args' : 'command';
    }
}

function wordEnd(src: string, from: number): number {
    let i = from;
    while (i < src.length && !WORD_STOPS.has(src.charAt(i))) {
        i += src.charAt(i) === '\\' ? PAIR : 1;
    }
    return Math.max(Math.min(i, src.length), from + 1);
}

function lexHeredocWord(state: LexState): void {
    const end = wordEnd(state.src, state.pos);
    const raw = state.src.slice(state.pos, end);
    state.pending.push({
        delimiter: raw.replaceAll(/['"\\]/g, ''),
        stripTabs: state.stripTabs,
    });
    state.heredocNext = false;
    state.mode = 'args';
    emit(state, 'plain', end);
}

function classifyCommandWord(state: LexState, text: string): SpanRole {
    state.mode = 'args';
    if (CHAINING.has(text)) {
        state.mode = 'command';
        return 'keyword';
    }
    if (BINDING.has(text)) {
        state.afterFor = true;
        return 'keyword';
    }
    return CLOSING.has(text) ? 'keyword' : 'command';
}

function classifyArgWord(state: LexState, text: string): SpanRole {
    if (state.afterFor && text === 'in') {
        state.afterFor = false;
        return 'keyword';
    }
    if (isFlag(text)) {
        return 'flag';
    }
    return isDigits(text) ? 'number' : 'plain';
}

function lexWord(state: LexState): void {
    const end = wordEnd(state.src, state.pos);
    const text = state.src.slice(state.pos, end);
    const next = state.src.charAt(end);
    if (isDigits(text) && (next === '<' || next === '>')) {
        emit(state, 'plain', end);
    } else if (state.mode === 'target') {
        state.mode = 'args';
        emit(state, 'plain', end);
    } else if (state.mode === 'command' && isAssignment(text)) {
        state.assignPending = text.endsWith('=');
        emit(state, 'variable', end);
    } else if (state.mode === 'command') {
        emit(state, classifyCommandWord(state, text), end);
    } else {
        emit(state, classifyArgWord(state, text), end);
    }
}

function stepToken(state: LexState, char: string): void {
    if (char === '#') {
        emit(state, 'comment', indexOrEnd(state.src, '\n', state.pos));
    } else if (char === "'") {
        settle(state);
        const close = indexOrEnd(state.src, "'", state.pos + 1);
        emit(state, 'string', close + 1);
    } else if (char === '"') {
        settle(state);
        state.inDouble = true;
        lexDoubleChunk(state, state.pos + 1);
    } else if (char === '$') {
        lexDollar(state);
    } else if (OPERATORS.has(char)) {
        lexOperator(state);
    } else {
        lexWord(state);
    }
}

function step(state: LexState): void {
    const char = state.src.charAt(state.pos);
    if (state.inDouble) {
        lexDoubleChunk(state, state.pos);
    } else if (char === '\n') {
        lexNewline(state);
    } else if (BLANKS.has(char)) {
        emit(state, 'plain', scanWhile(state.src, state.pos, BLANKS));
    } else if (state.heredocNext && !OPERATORS.has(char)) {
        lexHeredocWord(state);
    } else {
        stepToken(state, char);
    }
}

export function lexBash(src: string): Span[] {
    const state: LexState = {
        src,
        pos: 0,
        spans: [],
        mode: 'command',
        afterFor: false,
        inDouble: false,
        assignPending: false,
        heredocNext: false,
        pending: [],
        stripTabs: false,
    };
    while (state.pos < src.length) {
        step(state);
    }
    return state.spans;
}
