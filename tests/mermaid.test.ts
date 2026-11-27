/**
 * Mermaid normalization and rendering, including the failure path.
 */
import { describe, expect, test } from 'claude-code/testing';

import { normalizeMermaid, renderMermaid } from '../src/render/mermaid';

describe('normalizeMermaid', () => {
    test('splits a one-line semicolon source into one statement per line', () => {
        expect(normalizeMermaid('graph TD; A-->B; B-->C')).toBe(
            'graph TD\nA-->B\nB-->C',
        );
    });

    test('leaves a multi-line source alone', () => {
        expect(normalizeMermaid('graph TD\n  A-->B')).toBe('graph TD\n  A-->B');
    });
});

describe('renderMermaid', () => {
    test('renders a three-node flowchart as a multi-line box-drawing diagram', () => {
        const output = renderMermaid('graph TD\n  A-->B\n  B-->C');
        expect(output).not.toBeNull();
        expect(output?.split('\n').length).toBeGreaterThan(1);
        expect(output).toMatch(/[┌─│└]/);
    });

    test('renders the one-line semicolon form', () => {
        const output = renderMermaid('graph TD; A-->B; B-->C');
        expect(output?.split('\n').length).toBeGreaterThan(1);
    });

    test('returns null for unparseable source', () => {
        expect(renderMermaid('this is not mermaid')).toBeNull();
    });
});
