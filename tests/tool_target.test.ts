/**
 * One-line summary of a tool call: target and result.
 */
import { describe, expect, test } from 'claude-code/testing';

import { displayWidth } from '../src/render/width';
import { toolResult, toolTarget } from '../src/signals/tool_target';

const WIDE = 200;
const PATH_KEY = 'file_path';

describe('toolTarget', () => {
    test('file tools show their path', () => {
        expect(toolTarget('Read', { [PATH_KEY]: '/a/b.ts' }, WIDE)).toBe(
            '/a/b.ts',
        );
        expect(toolTarget('Edit', { [PATH_KEY]: '/a/c.ts' }, WIDE)).toBe(
            '/a/c.ts',
        );
    });

    test('a shell call shows the first line of its command', () => {
        expect(toolTarget('Bash', { command: 'ls -la\nrm x' }, WIDE)).toBe(
            'ls -la',
        );
    });

    test('a leading cd is dropped in all three path forms', () => {
        const run = (command: string): string =>
            toolTarget('Bash', { command }, WIDE);
        expect(run("cd '/tmp/a b' && ls -la")).toBe('ls -la');
        expect(run('cd "/tmp/a b" && ls -la')).toBe('ls -la');
        expect(run('cd /tmp/ab && ls -la')).toBe('ls -la');
    });

    test('a cd-only command and a cd later on stay whole', () => {
        expect(toolTarget('Bash', { command: 'cd /tmp/ab' }, WIDE)).toBe(
            'cd /tmp/ab',
        );
        expect(
            toolTarget('Bash', { command: 'ls && cd /tmp/ab && ls' }, WIDE),
        ).toBe('ls && cd /tmp/ab && ls');
    });

    test('searches show the pattern and fetches the address', () => {
        expect(toolTarget('Grep', { pattern: 'foo.*' }, WIDE)).toBe('foo.*');
        expect(toolTarget('WebFetch', { url: 'https://x.dev' }, WIDE)).toBe(
            'https://x.dev',
        );
        expect(toolTarget('WebSearch', { query: 'bun' }, WIDE)).toBe('bun');
    });

    test('an agent shows its description and an MCP tool its short name', () => {
        expect(toolTarget('Agent', { description: 'scan' }, WIDE)).toBe('scan');
        expect(toolTarget('mcp__srv__lookup', {}, WIDE)).toBe('lookup');
    });

    test('the target is cut to the width', () => {
        const target = toolTarget('Read', { [PATH_KEY]: '/aaaaaaaaaa' }, 5);
        expect(target).toBe('/aaa…');
    });

    test('an unknown tool gives no target', () => {
        expect(toolTarget('Mystery', { [PATH_KEY]: '/x' }, WIDE)).toBe('');
        expect(toolTarget('Read', null, WIDE)).toBe('');
    });
});

describe('toolResult', () => {
    test('shows the first non-empty line and the line count', () => {
        expect(toolResult('\nfirst\nsecond\nthird', WIDE)).toBe(
            'first (3 lines)',
        );
        expect(toolResult('only', WIDE)).toBe('only');
    });

    test('anything that is not text gives an empty string', () => {
        expect(toolResult(42, WIDE)).toBe('');
        expect(toolResult(null, WIDE)).toBe('');
        expect(toolResult('  \n', WIDE)).toBe('');
    });

    test('never exceeds the width asked', () => {
        const output = 'first line\nsecond\nthird';
        expect(displayWidth(toolResult(output, 5))).toBeLessThanOrEqual(5);
        expect(toolResult(output, 5)).not.toBe('');
        expect(displayWidth(toolResult(output, 0))).toBeLessThanOrEqual(0);
        expect(toolResult(output, 0)).toBe('');
        expect(toolResult(output, Number.NaN)).toBe('');
    });
});
