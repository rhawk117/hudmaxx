/**
 * Splits a shell command of any length into simple commands and their words,
 * reading the shared shell tokens, so the explainer reads each simple
 * command's own words and needs no length window. Quoted text is also kept
 * whole for a raw read. A heredoc body is read as commands too, so a script
 * fed to a shell is still explained. A repeated simple command is read once;
 * its key joins its words with NUL, so a command holding a NUL byte is read in
 * full instead.
 */
import { scanShell } from '../render/shell_tokens';
import type { TokenKind } from '../render/shell_tokens';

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

interface Reader {
    segments: Segment[];
    quoted: string[];
    words: string[];
    word: string | null;
    piped: boolean;
    /** The last character of the token before, for a redirect's ampersand. */
    before: string;
}

const PAIR = 2;
const SEPARATORS: ReadonlySet<string> = new Set(';|()`\n');
const BARE_REDIRECT = /^\d*>>?$/;
const REDIRECT = /^(?:\d*|&)>>?(.*)$/;
const DURATION = /^\d+(?:\.\d+)?[smhd]?$/;
const ASSIGNMENT = /^\w+=/;
const BARE_ESCAPE = /\\([\s\S]|$)/g;
const DOUBLE_ESCAPE = /\\([\n"$\\`])/g;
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

function appendText(reader: Reader, text: string): void {
    if (text !== '') {
        reader.word = (reader.word ?? '') + text;
    }
}

function endWord(reader: Reader): void {
    const { word, words } = reader;
    if (word === null) {
        return;
    }
    reader.word = null;
    const last = words.at(-1) ?? '';
    const operator = last.endsWith('>') && BARE_REDIRECT.test(last);
    if (operator && !word.startsWith('&')) {
        words[words.length - 1] = last + word;
        return;
    }
    words.push(word);
}

function endSegment(reader: Reader, separator: string): void {
    endWord(reader);
    if (reader.words.length > 0) {
        reader.segments.push({ words: reader.words, piped: reader.piped });
    }
    reader.words = [];
    reader.piped = separator === '|';
}

function unescapeLine(_match: string, next: string): string {
    return next === '\n' ? '' : next;
}

/** A quoted string joins the word unquoted and is kept whole for a raw read. */
function readQuoted(
    reader: Reader,
    text: string,
    { isDouble }: { isDouble: boolean },
): void {
    const close = text.length > 1 && text.endsWith(isDouble ? '"' : "'");
    const body = text.slice(1, close ? -1 : text.length);
    const value = isDouble
        ? body.replaceAll(DOUBLE_ESCAPE, unescapeLine)
        : body;
    reader.word = (reader.word ?? '') + value;
    reader.quoted.push(body);
}

function separatorAt(
    text: string,
    index: number,
    before: string,
): string | null {
    const pair = text.slice(index, index + PAIR);
    if (pair === '&&' || pair === '||') {
        return pair;
    }
    const char = text.charAt(index);
    if (char !== '&') {
        return SEPARATORS.has(char) ? char : null;
    }
    const redirect = before === '>' || pair === '&>';
    return redirect ? null : char;
}

/** An operator run splits commands at its separators; a redirect joins the word. */
function readOperator(reader: Reader, text: string): void {
    let index = 0;
    while (index < text.length) {
        const before = index === 0 ? reader.before : text.charAt(index - 1);
        const separator = separatorAt(text, index, before);
        if (separator === null) {
            appendText(reader, text.charAt(index));
            index += 1;
        } else {
            endSegment(reader, separator);
            index += separator.length;
        }
    }
}

/** What one token does to the words, given its kind and its text. */
function readToken(reader: Reader, kind: TokenKind, text: string): void {
    switch (kind) {
        case 'newline':
            endSegment(reader, '\n');
            return;
        case 'comment':
            return;
        case 'heredocBody':
            readShell(reader, text);
            return;
        case 'single':
        case 'double':
            readQuoted(reader, text, { isDouble: kind === 'double' });
            return;
        case 'operator':
            readOperator(reader, text);
            return;
        default:
            appendText(
                reader,
                text.includes('\\')
                    ? text.replaceAll(BARE_ESCAPE, unescapeLine)
                    : text,
            );
    }
}

function readShell(reader: Reader, src: string): void {
    scanShell(src, (kind, from, to) => {
        // NOTE:: a blank only ends the word, the hot path, so it slices nothing
        if (kind === 'blank') {
            endWord(reader);
        } else {
            readToken(reader, kind, src.slice(from, to));
        }
        reader.before = src.charAt(to - 1);
    });
}

function read(command: string): Reader {
    const reader: Reader = {
        segments: [],
        quoted: [],
        words: [],
        word: null,
        piped: false,
        before: '',
    };
    readShell(reader, command);
    endSegment(reader, '');
    return reader;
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
    const { segments, quoted } = read(command);
    const seen = command.includes('\0') ? null : new Set<string>();
    const commands = segments
        .filter(
            (segment, index) => !isRepeat(segment, segments[index + 1], seen),
        )
        .map((segment) => parse(segment))
        .flatMap((parsed) => expandShell(parsed));
    return { commands, quoted };
}
