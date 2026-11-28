/**
 * Splits a shell command of any length into simple commands and their words
 * in one forward pass, so the explainer reads each simple command's own words
 * and needs no length window. Quoted text is also kept whole for a raw read.
 * A repeated simple command is read once; its key joins its words with NUL,
 * so a command holding a NUL byte is read in full instead.
 */
export interface Parsed {
    words: string[];
    line: string;
    args: string[];
    targets: string[];
    name: string;
    piped: boolean;
    text: string;
}

export interface ShellCommands {
    commands: Parsed[];
    quoted: string[];
}

type Segment = Pick<Parsed, 'words' | 'piped'>;

interface Lexer {
    segments: Segment[];
    quoted: string[];
    words: string[];
    word: string | null;
    piped: boolean;
}

const ESCAPE_WIDTH = 2;
// NOTE:: plain spaces between specials split words natively, the cheap path.
const SPECIAL = /[^\S ]|['"\\;|&()`]/g;
const DOUBLE_ESCAPED: ReadonlySet<string> = new Set('\n"$\\`');
const SEPARATORS: ReadonlySet<string> = new Set(';|()`\n');
const BARE_REDIRECT = /^\d*>>?$/;
const REDIRECT = /^(?:\d*|&)>>?(.*)$/;
const DURATION = /^\d+(?:\.\d+)?[smhd]?$/;
const ASSIGNMENT = /^\w+=/;
export const SHORT_FLAGS = /^-\w*$/;

const PREFIXES = new Set('sudo env nohup time command exec'.split(' '));
const WRAPPERS: ReadonlySet<string> = new Set(['xargs', 'timeout', 'nice']);
export const SHELLS: ReadonlySet<string> = new Set(['sh', 'bash', 'zsh']);
export const FILE_COMMANDS: ReadonlySet<string> = new Set(
    'rm mv cp ls cat mkdir rmdir touch chmod chown ln tee shred'.split(' '),
);
const OTHER_KNOWN =
    'git dd find sed curl wget ssh scp nc gh docker rsync sh bash zsh npm bun pnpm yarn pip uv cargo';
const KNOWN_COMMANDS = new Set([...FILE_COMMANDS, ...OTHER_KNOWN.split(' ')]);

export function baseName(word: string): string {
    return word.slice(word.lastIndexOf('/') + 1);
}

function appendText(lexer: Lexer, text: string): void {
    if (text !== '') {
        lexer.word = (lexer.word ?? '') + text;
    }
}

function endWord(lexer: Lexer): void {
    const { word, words } = lexer;
    if (word === null) {
        return;
    }
    lexer.word = null;
    const last = words.at(-1) ?? '';
    const operator = last.endsWith('>') && BARE_REDIRECT.test(last);
    if (operator && !word.startsWith('&')) {
        words[words.length - 1] = last + word;
        return;
    }
    words.push(word);
}

function endSegment(lexer: Lexer, separator: string): void {
    endWord(lexer);
    if (lexer.words.length > 0) {
        lexer.segments.push({ words: lexer.words, piped: lexer.piped });
    }
    lexer.words = [];
    lexer.piped = separator === '|';
}

function indexOrEnd(text: string, search: string, from: number): number {
    const found = text.indexOf(search, from);
    return found === -1 ? text.length : found;
}

function unescaped(next: string): string {
    const kept = next === '\n' ? '' : next;
    return DOUBLE_ESCAPED.has(next) ? kept : `\\${next}`;
}

function readDouble(command: string, index: number, lexer: Lexer): number {
    let text = '';
    let from = index + 1;
    let quote = indexOrEnd(command, '"', from);
    let slash = indexOrEnd(command, '\\', from);
    while (slash < quote) {
        text +=
            command.slice(from, slash) + unescaped(command.charAt(slash + 1));
        from = slash + ESCAPE_WIDTH;
        if (quote < from) {
            quote = indexOrEnd(command, '"', from);
        }
        slash = indexOrEnd(command, '\\', from);
    }
    lexer.word = (lexer.word ?? '') + text + command.slice(from, quote);
    lexer.quoted.push(command.slice(index + 1, quote));
    return quote + 1;
}

function readQuoted(command: string, index: number, lexer: Lexer): number {
    if (command.charAt(index) === '"') {
        return readDouble(command, index, lexer);
    }
    const close = indexOrEnd(command, "'", index + 1);
    const body = command.slice(index + 1, close);
    lexer.word = (lexer.word ?? '') + body;
    lexer.quoted.push(body);
    return close + 1;
}

function readWords(lexer: Lexer, text: string): void {
    const pieces = text.split(' ');
    const last = pieces.length - 1;
    appendText(lexer, pieces[0] ?? '');
    if (last > 0) {
        endWord(lexer);
        pushWords(lexer, pieces.slice(1, last), text);
        appendText(lexer, pieces[last] ?? '');
    }
}

function pushWords(lexer: Lexer, pieces: string[], text: string): void {
    // NOTE:: with no '>' near them no word merges, so words are pushed as is.
    const slow =
        text.includes('>') || lexer.words.at(-1)?.endsWith('>') === true;
    if (slow) {
        for (const piece of pieces) {
            appendText(lexer, piece);
            endWord(lexer);
        }
        return;
    }
    const kept = text.includes('  ')
        ? pieces.filter((piece) => piece !== '')
        : pieces;
    if (kept.length > lexer.words.length) {
        lexer.words = lexer.words.concat(kept);
        return;
    }
    for (const piece of kept) {
        lexer.words.push(piece);
    }
}

function separatorAt(command: string, index: number): string | null {
    const pair = command.slice(index, index + ESCAPE_WIDTH);
    if (pair === '&&' || pair === '||') {
        return pair;
    }
    const char = command.charAt(index);
    if (char !== '&') {
        return SEPARATORS.has(char) ? char : null;
    }
    const redirect = command.charAt(index - 1) === '>' || pair === '&>';
    return redirect ? null : char;
}

function readSpecial(command: string, index: number, lexer: Lexer): number {
    const char = command.charAt(index);
    if (char === '\\') {
        const next = command.charAt(index + 1);
        appendText(lexer, next === '\n' ? '' : next);
        return index + ESCAPE_WIDTH;
    }
    if (char === "'" || char === '"') {
        return readQuoted(command, index, lexer);
    }
    const separator = separatorAt(command, index);
    if (separator !== null) {
        endSegment(lexer, separator);
        return index + separator.length;
    }
    if (char === '&') {
        appendText(lexer, char);
    } else {
        endWord(lexer);
    }
    return index + 1;
}

function lex(command: string): Lexer {
    const lexer: Lexer = {
        segments: [],
        quoted: [],
        words: [],
        word: null,
        piped: false,
    };
    let index = 0;
    while (index < command.length) {
        SPECIAL.lastIndex = index;
        const stop = SPECIAL.exec(command)?.index ?? command.length;
        readWords(lexer, command.slice(index, stop));
        index =
            stop < command.length ? readSpecial(command, stop, lexer) : stop;
    }
    endSegment(lexer, '');
    return lexer;
}

export function firstIndex(
    words: readonly string[],
    from: number,
    test: (word: string) => boolean,
): number {
    for (let index = from; index < words.length; index += 1) {
        if (test(words[index] ?? '')) {
            return index;
        }
    }
    return words.length;
}

function isFlagOrTime(word: string): boolean {
    return word.startsWith('-') || DURATION.test(word);
}

function isCommandWord(word: string): boolean {
    const name = baseName(word);
    const known = KNOWN_COMMANDS.has(name) || name.startsWith('mkfs');
    return known || WRAPPERS.has(word);
}

function skipPrefixes(words: readonly string[], from: number): number {
    return firstIndex(
        words,
        from,
        (word) =>
            !PREFIXES.has(word) &&
            !(word.includes('=') && ASSIGNMENT.test(word)),
    );
}

function commandStart(words: readonly string[]): number {
    let start = skipPrefixes(words, 0);
    // NOTE:: a wrapper also ends the search, so nested wrappers cost one pass.
    while (WRAPPERS.has(words[start] ?? '')) {
        let next = firstIndex(words, start + 1, isCommandWord);
        if (next === words.length) {
            next = firstIndex(words, start + 1, (word) => !isFlagOrTime(word));
        }
        start = skipPrefixes(words, next);
    }
    return start;
}

function withoutRedirects(all: readonly string[], targets: string[]): string[] {
    const words: string[] = [];
    for (const word of all) {
        const target = REDIRECT.exec(word)?.[1] ?? null;
        if (target === null) {
            words.push(word);
        } else if (target !== '' && !target.startsWith('&')) {
            targets.push(target);
        }
    }
    return words;
}

function parse(segment: Segment): Parsed {
    const text = segment.words.join(' ');
    const targets: string[] = [];
    let { words } = segment;
    if (text.includes('>')) {
        words = withoutRedirects(words, targets);
    }
    const start = commandStart(words);
    const name = baseName(words[start] ?? '');
    const args = words.slice(start + 1);
    const line = args.length === 0 ? name : `${name} ${args.join(' ')}`;
    return { words, name, line, args, targets, piped: segment.piped, text };
}

function shellScript(parsed: Parsed): string | null {
    if (!SHELLS.has(parsed.name)) {
        return null;
    }
    const { args } = parsed;
    for (let index = 0; SHORT_FLAGS.test(args[index] ?? ''); index += 1) {
        if (args[index]?.includes('c') === true) {
            return args[index + 1] ?? null;
        }
    }
    return null;
}

function expandShell(parsed: Parsed): Parsed[] {
    const script = shellScript(parsed);
    if (script === null) {
        return [parsed];
    }
    return simpleCommands(script).commands.map((inner, index) => ({
        ...inner,
        piped: index === 0 ? parsed.piped : inner.piped,
    }));
}

function isRepeat(
    segment: Segment,
    next: Segment | undefined,
    seen: Set<string> | null,
): boolean {
    // NOTE:: a pipe end reads its neighbour, so it is never dropped as a repeat.
    if (seen === null || segment.piped || next?.piped === true) {
        return false;
    }
    const key = segment.words.join('\0');
    const repeat = seen.has(key);
    seen.add(key);
    return repeat;
}

export function simpleCommands(command: string): ShellCommands {
    const { segments, quoted } = lex(command);
    const seen = command.includes('\0') ? null : new Set<string>();
    const commands = segments
        .filter(
            (segment, index) => !isRepeat(segment, segments[index + 1], seen),
        )
        .map((segment) => parse(segment))
        .flatMap((parsed) => expandShell(parsed));
    return { commands, quoted };
}
