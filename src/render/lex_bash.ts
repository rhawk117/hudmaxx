/**
 * Bash lexer: colours the shared shell tokens, giving each span one syntax
 * role. Joining the span texts gives back the input exactly. It holds no I/O
 * and no regex over the whole input, so cost is linear.
 */
import type { SyntaxRole } from '../palette/themes';
import {
    NAME_CHARS,
    NAME_STARTS,
    SUBSTITUTION,
    isDigits,
    nextInDouble,
    scanWhile,
    shellTokens,
    variableEnd,
} from './shell_tokens';
import type { Token } from './shell_tokens';

export type SpanRole = SyntaxRole | 'plain';

export interface Span {
    role: SpanRole;
    text: string;
}

type Mode = 'command' | 'args' | 'target';

interface ColourState {
    spans: Span[];
    mode: Mode;
    afterFor: boolean;
    assignPending: boolean;
}

const DIGITS = new Set('0123456789');
const PAIR = 2;
const CHAINING = new Set('if then elif else while until do'.split(' '));
const BINDING = new Set(['for', 'select', 'case']);
const CLOSING = new Set(['done', 'fi', 'esac', 'function']);

function emit(state: ColourState, role: SpanRole, text: string): void {
    if (text !== '') {
        state.spans.push({ role, text });
    }
}

function settle(state: ColourState): void {
    if (state.assignPending) {
        state.assignPending = false;
        return;
    }
    state.mode = 'args';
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

/** A double-quoted string is a string span, broken around each variable. */
function colourDouble(state: ColourState, text: string): void {
    let from = 0;
    let i = 1;
    while (i < text.length && text.charAt(i) !== '"') {
        const end = variableEnd(text, i);
        if (end > i) {
            emit(state, 'string', text.slice(from, i));
            emit(state, 'variable', text.slice(i, end));
            from = end;
        }
        i = nextInDouble(text, i);
    }
    emit(state, 'string', text.slice(from));
}

function colourOperator(state: ColourState, text: string): void {
    emit(state, 'operator', text);
    if (text === SUBSTITUTION) {
        state.mode = 'command';
        return;
    }
    state.afterFor = false;
    if (text === '<<' || text === '<<-') {
        state.mode = 'target';
    } else if (text.endsWith('(')) {
        state.mode = 'command';
    } else if (text.includes('<') || text.includes('>')) {
        state.mode = 'target';
    } else {
        state.mode = text.endsWith(')') ? 'args' : 'command';
    }
}

function commandRole(state: ColourState, text: string): SpanRole {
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

function argRole(state: ColourState, text: string): SpanRole {
    if (state.afterFor && text === 'in') {
        state.afterFor = false;
        return 'keyword';
    }
    if (isFlag(text)) {
        return 'flag';
    }
    return isDigits(text) ? 'number' : 'plain';
}

function wordRole(state: ColourState, text: string, next: string): SpanRole {
    if (isDigits(text) && (next === '<' || next === '>')) {
        return 'plain';
    }
    if (state.mode === 'target') {
        state.mode = 'args';
        return 'plain';
    }
    if (state.mode === 'command' && isAssignment(text)) {
        state.assignPending = text.endsWith('=');
        return 'variable';
    }
    return state.mode === 'command'
        ? commandRole(state, text)
        : argRole(state, text);
}

function colourQuoted(state: ColourState, token: Token): void {
    settle(state);
    if (token.kind === 'double') {
        colourDouble(state, token.text);
    } else if (token.kind === 'single') {
        emit(state, 'string', token.text);
    } else {
        emit(state, token.text === '$' ? 'plain' : 'variable', token.text);
    }
}

function colourBreak(state: ColourState, token: Token): void {
    if (token.kind === 'newline') {
        state.mode = 'command';
        state.afterFor = false;
    } else if (token.kind === 'heredocWord') {
        state.mode = 'args';
    }
    emit(state, token.kind === 'heredocBody' ? 'string' : 'plain', token.text);
}

function colour(state: ColourState, token: Token, next: string): void {
    switch (token.kind) {
        case 'word':
            emit(state, wordRole(state, token.text, next), token.text);
            return;
        case 'operator':
            colourOperator(state, token.text);
            return;
        case 'comment':
            emit(state, 'comment', token.text);
            return;
        case 'single':
        case 'double':
        case 'dollar':
            colourQuoted(state, token);
            return;
        default:
            colourBreak(state, token);
    }
}

export function lexBash(src: string): Span[] {
    const state: ColourState = {
        spans: [],
        mode: 'command',
        afterFor: false,
        assignPending: false,
    };
    const tokens = shellTokens(src);
    tokens.forEach((token, index) => {
        colour(state, token, tokens[index + 1]?.text.charAt(0) ?? '');
    });
    return state.spans;
}
