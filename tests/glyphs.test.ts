/**
 * Glyph sets: tools map to their glyph and role; Unicode glyphs are one column.
 */
import { describe, expect, test } from 'claude-code/testing';
import {
    MARKS,
    UNICODE_GLYPHS,
    statusGlyph,
    toolGlyph,
} from '../src/palette/glyphs';
import { displayWidth } from '../src/render/width';

describe('toolGlyph', () => {
    test('maps each named tool to its glyph and role', () => {
        expect(toolGlyph('Grep', 'unicode')).toEqual({
            glyph: '◎',
            role: 'toolGrep',
        });
        expect(toolGlyph('Read', 'unicode')).toEqual({
            glyph: '▤',
            role: 'toolRead',
        });
        expect(toolGlyph('Edit', 'unicode')).toEqual({
            glyph: '✎',
            role: 'toolEdit',
        });
        expect(toolGlyph('Write', 'unicode')).toEqual({
            glyph: '✚',
            role: 'toolWrite',
        });
        expect(toolGlyph('Bash', 'unicode')).toEqual({
            glyph: '▶',
            role: 'toolBash',
        });
        expect(toolGlyph('Glob', 'unicode')).toEqual({
            glyph: '✱',
            role: 'toolGlob',
        });
        expect(toolGlyph('Agent', 'unicode')).toEqual({
            glyph: '◆',
            role: 'toolAgent',
        });
        expect(toolGlyph('WebFetch', 'unicode')).toEqual({
            glyph: '↓',
            role: 'toolWeb',
        });
    });

    test('gives an MCP tool the diamond and an unknown tool the square', () => {
        expect(toolGlyph('mcp__srv__run', 'unicode')).toEqual({
            glyph: '◇',
            role: 'toolMcp',
        });
        expect(toolGlyph('Mystery', 'unicode')).toEqual({
            glyph: '▪',
            role: 'toolOther',
        });
    });

    test('keeps the role across sets', () => {
        expect(toolGlyph('Bash', 'nerd').role).toBe('toolBash');
        expect(toolGlyph('mcp__a__b', 'nerd').role).toBe('toolMcp');
        expect(toolGlyph('Mystery', 'nerd').role).toBe('toolOther');
    });
});

describe('statusGlyph', () => {
    test('returns a glyph for every status in both sets', () => {
        for (const status of [
            'running',
            'ok',
            'failed',
            'idle',
            'waiting',
        ] as const) {
            expect(statusGlyph(status, 'unicode').length).toBeGreaterThan(0);
            expect(statusGlyph(status, 'nerd').length).toBeGreaterThan(0);
        }
    });
});

describe('failed and nesting marks', () => {
    test('failed status is the cross mark of the target look', () => {
        expect(statusGlyph('failed', 'unicode')).toBe('✕');
    });

    test('MARKS holds the times and elbow marks', () => {
        expect(MARKS.times).toBe('×');
        expect(MARKS.elbow).toBe('└');
    });

    test('MARKS holds the band turn and running marks', () => {
        expect(MARKS.turn).toBe('▸');
        expect(MARKS.running).toBe('◐');
    });

    test('MARKS holds the interrupted mark', () => {
        expect(MARKS.interrupted).toBe('⊘');
    });
});

describe('unicode set', () => {
    test('every glyph measures one column', () => {
        for (const glyph of UNICODE_GLYPHS) {
            expect(displayWidth(glyph)).toBe(1);
        }
    });
});

describe('MARKS', () => {
    test('every mark measures one column', () => {
        for (const mark of Object.values(MARKS)) {
            expect(displayWidth(mark)).toBe(1);
        }
    });
});
