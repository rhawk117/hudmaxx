/**
 * Shell tokenizer: one forward scan that splits a command line into tokens
 * (blanks, newlines, words, quoted strings, variables, operators, comments
 * and heredoc bodies). Joining the token texts gives back the input exactly.
 * The bash lexer colours these tokens and the command splitter reads its
 * words from them, so both read the same shell. Cost is linear.
 */
export type TokenKind =
    | 'blank'
    | 'newline'
    | 'word'
    | 'single'
    | 'double'
    | 'dollar'
    | 'operator'
    | 'comment'
    | 'heredocWord'
    | 'heredocBody';

export interface Token {
    kind: TokenKind;
    text: string;
}

interface Heredoc {
    delimiter: string;
    stripTabs: boolean;
}

/** Receives each token as its kind and its start and end offsets. */
export type TokenVisitor = (kind: TokenKind, from: number, to: number) => void;

interface ScanState {
    src: string;
    pos: number;
    visit: TokenVisitor;
    heredocNext: boolean;
    stripTabs: boolean;
    pending: Heredoc[];
}

const BLANKS = new Set([' ', '\t', '\r']);
export const OPERATORS: ReadonlySet<string> = new Set([
    '|',
    '&',
    ';',
    '<',
    '>',
    '(',
    ')',
    '`',
]);
const WORD_STOPS = new Set([...BLANKS, ...OPERATORS, '\n', "'", '"', '$']);
const DIGITS = new Set('0123456789');
const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_';
export const NAME_CHARS: ReadonlySet<string> = new Set(`${LETTERS}0123456789`);
export const NAME_STARTS: ReadonlySet<string> = new Set(LETTERS);
const SPECIAL_PARAMS = new Set('?@*#$!-');
const PAIR = 2;

/** The substitution opener, a dollar and a parenthesis, read as one operator. */
export const SUBSTITUTION = '$(';

export function scanWhile(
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

export function indexOrEnd(src: string, needle: string, from: number): number {
    const found = src.indexOf(needle, from);
    return found === -1 ? src.length : found;
}

export function isDigits(text: string): boolean {
    return text.length > 0 && scanWhile(text, 0, DIGITS) === text.length;
}

/** Where the variable starting at pos ends; pos itself when none starts there. */
export function dollarEnd(src: string, pos: number): number {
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

function push(state: ScanState, kind: TokenKind, end: number): void {
    const stop = Math.min(end, state.src.length);
    if (stop <= state.pos) {
        return;
    }
    state.visit(kind, state.pos, stop);
    state.pos = stop;
}

function bodyEnd(src: string, from: number, heredoc: Heredoc): number {
    let cursor = from;
    while (cursor < src.length) {
        const stop = indexOrEnd(src, '\n', cursor);
        const line = src.slice(cursor, stop);
        cursor = Math.min(stop + 1, src.length);
        const candidate = heredoc.stripTabs ? line.replace(/^\t+/, '') : line;
        if (candidate === heredoc.delimiter) {
            break;
        }
    }
    return cursor;
}

function scanNewline(state: ScanState): void {
    push(state, 'newline', state.pos + 1);
    state.heredocNext = false;
    for (const heredoc of state.pending) {
        push(state, 'heredocBody', bodyEnd(state.src, state.pos, heredoc));
    }
    state.pending = [];
}

/** Where a variable starting at i ends; i itself when none starts there. */
export function variableEnd(src: string, i: number): number {
    return src.charAt(i) === '$' ? dollarEnd(src, i) : i;
}

/** The next position inside a double-quoted string; a variable is skipped whole. */
export function nextInDouble(src: string, i: number): number {
    const variable = variableEnd(src, i);
    if (variable > i) {
        return variable;
    }
    return i + (src.charAt(i) === '\\' ? PAIR : 1);
}

function doubleEnd(src: string, from: number): number {
    let i = from + 1;
    while (i < src.length && src.charAt(i) !== '"') {
        i = nextInDouble(src, i);
    }
    return Math.min(i + 1, src.length);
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

function scanOperator(state: ScanState): void {
    const end = operatorEnd(state.src, state.pos);
    const text = state.src.slice(state.pos, end);
    push(state, 'operator', end);
    if (text === '<<' || text === '<<-') {
        state.heredocNext = true;
        state.stripTabs = text === '<<-';
    }
}

export function wordEnd(src: string, from: number): number {
    let i = from;
    while (i < src.length && !WORD_STOPS.has(src.charAt(i))) {
        i += src.charAt(i) === '\\' ? PAIR : 1;
    }
    return Math.max(Math.min(i, src.length), from + 1);
}

function scanHeredocWord(state: ScanState): void {
    const end = wordEnd(state.src, state.pos);
    const raw = state.src.slice(state.pos, end);
    state.pending.push({
        delimiter: raw.replaceAll(/['"\\]/g, ''),
        stripTabs: state.stripTabs,
    });
    state.heredocNext = false;
    push(state, 'heredocWord', end);
}

function scanDollar(state: ScanState): void {
    const { src, pos } = state;
    if (src.charAt(pos + 1) === '(') {
        push(state, 'operator', pos + PAIR);
        return;
    }
    push(state, 'dollar', Math.max(dollarEnd(src, pos), pos + 1));
}

/** A hash opens a comment only where a word starts, as in bash. */
function isWordStart(src: string, pos: number): boolean {
    const before = src.charAt(pos - 1);
    return (
        pos === 0 ||
        before === '\n' ||
        BLANKS.has(before) ||
        OPERATORS.has(before)
    );
}

function scanToken(state: ScanState, char: string): void {
    const { src, pos } = state;
    if (char === '#' && isWordStart(src, pos)) {
        push(state, 'comment', indexOrEnd(src, '\n', pos));
    } else if (char === "'") {
        push(state, 'single', indexOrEnd(src, "'", pos + 1) + 1);
    } else if (char === '"') {
        push(state, 'double', doubleEnd(src, pos));
    } else if (char === '$') {
        scanDollar(state);
    } else if (OPERATORS.has(char)) {
        scanOperator(state);
    } else {
        push(state, 'word', wordEnd(src, pos));
    }
}

function step(state: ScanState): void {
    const char = state.src.charAt(state.pos);
    if (char === '\n') {
        scanNewline(state);
    } else if (BLANKS.has(char)) {
        push(state, 'blank', scanWhile(state.src, state.pos, BLANKS));
    } else if (state.heredocNext && !OPERATORS.has(char)) {
        scanHeredocWord(state);
    } else {
        scanToken(state, char);
    }
}

/** Scans src once, handing each token to visit; nothing is allocated per token. */
export function scanShell(src: string, visit: TokenVisitor): void {
    const state: ScanState = {
        src,
        pos: 0,
        visit,
        heredocNext: false,
        stripTabs: false,
        pending: [],
    };
    while (state.pos < src.length) {
        step(state);
    }
}

export function shellTokens(src: string): Token[] {
    const tokens: Token[] = [];
    scanShell(src, (kind, from, to) => {
        tokens.push({ kind, text: src.slice(from, to) });
    });
    return tokens;
}
