/**
 * Shell tokenizer: the token texts join back to the input, and each token
 * carries the kind both the bash lexer and the command splitter read.
 */
import { describe, expect, test } from 'claude-code/testing';

import { shellTokens } from '../src/render/shell_tokens';
import type { Token } from '../src/render/shell_tokens';

function kinds(src: string): Array<[Token['kind'], string]> {
    return shellTokens(src).map((token) => [token.kind, token.text]);
}

describe('shellTokens', () => {
    test('joining the token texts gives back the input', () => {
        const src =
            'a=1 ls -la "$HOME/x" \'y\' 2>&1 | grep -v z # done\ncat <<EOF\nbody\nEOF\n';
        expect(
            shellTokens(src)
                .map((token) => token.text)
                .join(''),
        ).toBe(src);
    });

    test('quotes, variables and operators are their own tokens', () => {
        expect(kinds('echo "a $b" $c|wc')).toEqual([
            ['word', 'echo'],
            ['blank', ' '],
            ['double', '"a $b"'],
            ['blank', ' '],
            ['dollar', '$c'],
            ['operator', '|'],
            ['word', 'wc'],
        ]);
    });

    test('a heredoc body is one token after its newline', () => {
        expect(kinds('cat <<EOF\nrm x\nEOF\nls')).toEqual([
            ['word', 'cat'],
            ['blank', ' '],
            ['operator', '<<'],
            ['heredocWord', 'EOF'],
            ['newline', '\n'],
            ['heredocBody', 'rm x\nEOF\n'],
            ['word', 'ls'],
        ]);
    });

    test('a hash opens a comment only where a word starts', () => {
        expect(kinds('a #b')).toEqual([
            ['word', 'a'],
            ['blank', ' '],
            ['comment', '#b'],
        ]);
        expect(kinds('"a"#;b').map(([kind]) => kind)).toEqual([
            'double',
            'word',
            'operator',
            'word',
        ]);
    });
});
