/**
 * Bash lexer: roles per token, exact round trip, and a speed bound.
 */
import { describe, expect, test } from 'claude-code/testing';
import { lexBash } from '../src/render/lex_bash';
import type { Span } from '../src/render/lex_bash';

const LONG_LENGTH = 200_000;
const SHORT_LENGTH = 50_000;
const SPEED_LIMIT_MS = 500;
const RATIO_LIMIT = 8;
const RUNS = 3;
const ATTEMPTS = 3;
const CHUNK = 'echo "a $B" -x | grep 12 ';

const SHAPES: ReadonlyArray<(length: number) => string> = [
    (length) => CHUNK.repeat(Math.ceil(length / CHUNK.length)),
    (length) => 'a'.repeat(length),
    (length) => '"'.repeat(length),
];

function join(spans: readonly Span[]): string {
    return spans.map((span) => span.text).join('');
}

function bestOf(input: string): number {
    let best = Number.POSITIVE_INFINITY;
    for (let run = 0; run < RUNS; run++) {
        const start = performance.now();
        const spans = lexBash(input);
        best = Math.min(best, performance.now() - start);
        expect(join(spans)).toBe(input);
    }
    return best;
}

function attemptWithinBounds(make: (length: number) => string): boolean {
    const small = bestOf(make(SHORT_LENGTH));
    const large = bestOf(make(LONG_LENGTH));
    return large < small * RATIO_LIMIT && large < SPEED_LIMIT_MS;
}

function withinBounds(make: (length: number) => string): boolean {
    // Load only adds time, so one attempt inside the bounds proves them.
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
        if (attemptWithinBounds(make)) {
            return true;
        }
    }
    return false;
}

function roleOf(input: string, text: string): string | undefined {
    return lexBash(input).find((span) => span.text === text)?.role;
}

describe('lexBash roles', () => {
    test('the first word of every simple command is a command', () => {
        expect(roleOf('ls -la', 'ls')).toBe('command');
        expect(roleOf('a | grep x', 'grep')).toBe('command');
        expect(roleOf('a && make; ./run', 'make')).toBe('command');
        expect(roleOf('a && make; ./run', './run')).toBe('command');
        expect(roleOf('ls\nwc -l', 'wc')).toBe('command');
        expect(roleOf('FOO=1 env', 'env')).toBe('command');
    });

    test('short and long options are flags', () => {
        expect(roleOf('ls -x --long', '-x')).toBe('flag');
        expect(roleOf('ls -x --long', '--long')).toBe('flag');
    });

    test('quoted text is a string, with variables split out', () => {
        expect(roleOf("echo 'a b'", "'a b'")).toBe('string');
        expect(roleOf('echo "a b"', '"a b"')).toBe('string');
        expect(roleOf('echo "a $HOME b"', '$HOME')).toBe('variable');
    });

    test('dollar names and braces are variables', () => {
        expect(roleOf('echo $NAME', '$NAME')).toBe('variable');
        expect(roleOf('echo ${NAME}', '${NAME}')).toBe('variable');
    });

    test('pipes, and-lists, semicolons and redirects are operators', () => {
        for (const op of ['|', '&&', ';', '>']) {
            expect(roleOf(`a ${op} b`, op)).toBe('operator');
        }
    });

    test('if, for and do are keywords', () => {
        const input = 'if true; then for x in 1 2; do echo $x; done; fi';
        for (const word of ['if', 'then', 'for', 'in', 'do', 'done', 'fi']) {
            expect(roleOf(input, word)).toBe('keyword');
        }
        expect(roleOf(input, 'true')).toBe('command');
    });

    test('numbers and comments', () => {
        expect(roleOf('sleep 30', '30')).toBe('number');
        expect(roleOf('ls # note here', '# note here')).toBe('comment');
        expect(roleOf('echo a#b', 'a#b')).toBe('plain');
    });
});

describe('lexBash round trip', () => {
    const inputs = [
        '',
        'echo "unterminated',
        "echo 'unterminated",
        'echo ${unterminated',
        'cat <<EOF\nline $X\nEOF\nls',
        'cat <<-"EOF"\n\tbody\n\tEOF',
        'cat <<EOF\nno end',
        'echo café 😀 "日本"',
        'a \\\n b \\',
        'echo $(date) `x` 2>&1 >> f',
    ];

    test('joining the spans gives back the input', () => {
        for (const input of inputs) {
            expect(join(lexBash(input))).toBe(input);
        }
    });

    test('heredoc bodies are strings and the command after resumes', () => {
        const spans = lexBash('cat <<EOF\nline\nEOF\nls');
        expect(spans.find((s) => s.text.includes('line'))?.role).toBe('string');
        expect(spans.at(-1)).toEqual({ role: 'command', text: 'ls' });
    });
});

describe('lexBash dash heredoc', () => {
    test('the command after a <<- heredoc is a command', () => {
        const input = 'cat <<-EOF\n\tbody\n\tEOF\nls -l';
        const spans = lexBash(input);
        expect(join(spans)).toBe(input);
        expect(spans.find((s) => s.text === '<<-')?.role).toBe('operator');
        expect(spans.find((s) => s.text.includes('body'))?.role).toBe('string');
        expect(roleOf(input, 'ls')).toBe('command');
        expect(roleOf(input, '-l')).toBe('flag');
    });

    test('a plain << heredoc needs an unindented delimiter', () => {
        const input = 'cat <<EOF\n\tEOF\nEOF\nls';
        expect(roleOf(input, 'ls')).toBe('command');
        expect(lexBash('cat <<EOF\n\tEOF\nls').at(-1)?.role).toBe('string');
    });
});

describe('lexBash here-string', () => {
    test('<<< followed by a dash is not a <<<- operator', () => {
        const spans = lexBash('cat <<<-x');
        expect(spans.some((span) => span.text === '<<<-')).toBe(false);
        expect(roleOf('cat <<<-x', '<<<')).toBe('operator');
        expect(join(spans)).toBe('cat <<<-x');
    });
});

describe('lexBash speed', () => {
    test('lexing time grows no faster than linearly with input size', () => {
        for (const make of SHAPES) {
            expect(withinBounds(make)).toBe(true);
        }
    });
});
