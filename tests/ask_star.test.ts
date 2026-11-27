/**
 * Recommended star: the rewrite is checked by hand, an input with no
 * recommended option comes back equal, and a mount hands the engine node the
 * starred labels.
 */
import { describe, expect, test } from 'claude-code/testing';
import type { FoundElement } from 'claude-code/testing';

import { MARKS } from '../src/palette/glyphs';
import { starQuestions } from '../src/surfaces/ask_question';

const RAW = [
    {
        header: 'Storage',
        question: 'Which storage should the cache use?',
        multiSelect: false,
        options: [
            { label: 'Redis (Recommended)', description: 'Fast.' },
            { label: 'Memory', description: 'Simple.' },
        ],
    },
];

function labels(questions: unknown): string[] {
    const list = questions as typeof RAW;
    return list.flatMap((q) => q.options.map((option) => option.label));
}

describe('starQuestions', () => {
    test('replaces the suffix with a star and keeps every other field', () => {
        const out = starQuestions(RAW);
        expect(labels(out)).toEqual([`${MARKS.star} Redis`, 'Memory']);
        expect(out[0]?.header).toBe('Storage');
        expect(out[0]?.multiSelect).toBe(false);
        expect(out[0]?.options[0]?.description).toBe('Fast.');
        expect(out[0]?.options).toHaveLength(2);
        expect(labels(RAW)[0]).toBe('Redis (Recommended)');
    });

    test('an input with no recommended option is returned equal', () => {
        const plain = [
            { ...RAW[0], options: [{ label: 'A', description: 'a' }] },
        ];
        expect(starQuestions(plain)).toEqual(plain);
    });
});

function findEngine(node: FoundElement): FoundElement | null {
    if (node.type === 'engine') {
        return node;
    }
    const kids = node.children as Array<FoundElement | string>;
    for (const kid of kids) {
        if (typeof kid !== 'string') {
            const hit = findEngine(kid);
            if (hit !== null) {
                return hit;
            }
        }
    }
    return null;
}

describe('registerAskQuestion star', () => {
    test('the engine node received the starred labels', async ($, on) => {
        let seen: unknown = null;
        on('clock.now', () => ({ value: 100_000 }));
        on('ui.render', { component: 'AskUserQuestion' }, (_$, e) => {
            seen = e.props.questions;
            return { type: 'engine', ref: 1 };
        });
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'AskUserQuestion',
            requestId: 'star1',
            props: { tool: 'AskUserQuestion', questions: RAW },
            viewport: { columns: 40, rows: 30 },
        });
        const root = (await m.drawn()) as unknown as FoundElement;
        expect(findEngine(root)).not.toBeNull();
        expect(labels(seen)).toEqual([`${MARKS.star} Redis`, 'Memory']);
        await m.unmount();
    });
});
