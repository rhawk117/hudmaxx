/**
 * Agent message surface: the sender test, the wrap and the header by hand at
 * four widths, then the site mounted through the kit.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine, FoundElement } from 'claude-code/testing';

import { displayWidth } from '../src/render/width';
import {
    isAgentMessage,
    messageHeaderRow,
    wrapText,
} from '../src/surfaces/agent_message';
import type { MessageView } from '../src/surfaces/agent_message';

const WIDTHS = [80, 110, 144, 200];

const VIEW: MessageView = {
    sender: 'code-scout',
    model: 'haiku',
    elapsedMs: 18_000,
    glyphs: 'unicode',
};

function topLine(view: MessageView, columns: number): string {
    return messageHeaderRow(view, columns)
        .map((cell) => cell.text)
        .join('');
}

describe('isAgentMessage', () => {
    test('needs a named sender that is not the person', () => {
        const from = { name: 'scout' };
        expect(isAgentMessage({ origin: { kind: 'unclassified' }, from })).toBe(
            true,
        );
        expect(isAgentMessage({ origin: { kind: 'composer' }, from })).toBe(
            false,
        );
        expect(isAgentMessage({ origin: { kind: 'unclassified' } })).toBe(
            false,
        );
    });
});

describe('wrapText', () => {
    test('no row is wider than the card at four widths', () => {
        const text = `${'word '.repeat(80)}${'x'.repeat(300)}\nsecond line`;
        for (const columns of WIDTHS) {
            const rows = wrapText(text, columns - 4);
            expect(rows.length).toBeGreaterThan(1);
            for (const row of rows) {
                expect(displayWidth(row)).toBeLessThanOrEqual(columns - 4);
            }
        }
    });

    test('keeps newlines and short text whole', () => {
        expect(wrapText('a b\nc', 20)).toEqual(['a b', 'c']);
    });
});

describe('messageHeaderRow', () => {
    test('is as wide as the space between the corners at four widths', () => {
        for (const columns of WIDTHS) {
            const line = topLine(VIEW, columns);
            expect(line).toMatch(/^─ ☺ code-scout · haiku ─+ 18\.0s ─$/);
            expect(displayWidth(line)).toBe(columns - 2);
        }
    });

    test('leaves out the model and the time when state has none', () => {
        const line = topLine({ ...VIEW, model: null, elapsedMs: null }, 80);
        expect(line).toMatch(/^─ ☺ code-scout ─+$/);
        expect(displayWidth(line)).toBe(78);
    });
});

function stubAgents(on: On): void {
    mock.clock(on);
    const agent = {
        id: 'a1',
        name: 'code-scout',
        type: 'Explore',
        model: 'haiku',
        startedAt: 0,
        endedAt: 5_000,
        currentTool: null,
        currentTarget: null,
    };
    on('state.get', (_api, e) => {
        const key = (e as unknown as { key: string }).key;
        const value = key === 'agents' ? [agent] : undefined;
        return { value: { value, version: 1 } };
    });
}

async function mountMessage(
    $: Engine,
    props: {
        origin: { kind: 'unclassified' | 'composer' };
        from?: { name: string };
    },
    columns: number,
) {
    return $.ui.mount({
        plugin: 'hudmaxx',
        surface: 'terminal',
        component: 'UserMessage',
        requestId: 'u-1',
        props: { text: 'found it', isExpanded: true, ...props },
        viewport: { columns, rows: 30 },
    });
}

describe('registerAgentMessage', () => {
    test('draws a card with the header over its border at four widths', async ($, on) => {
        stubAgents(on);
        for (const columns of WIDTHS) {
            const m = await mountMessage(
                $,
                {
                    origin: { kind: 'unclassified' },
                    from: { name: 'code-scout' },
                },
                columns,
            );
            const boxes = await m.findAll({ type: 'Box' });
            const [card, title] = (boxes[0]?.children ?? []) as FoundElement[];
            expect(card?.props.borderStyle).toBe('round');
            expect(title?.props.width).toBe(columns - 2);
            expect(await m.find({ type: 'Text', text: 'haiku' })).toBeDefined();
            expect(
                await m.find({ type: 'Text', text: 'found it' }),
            ).toBeDefined();
            await m.unmount();
        }
    });

    test('leaves a message the person typed to the engine', async ($, on) => {
        stubAgents(on);
        const m = await mountMessage($, { origin: { kind: 'composer' } }, 80);
        const boxes = await m.findAll({ type: 'Box' });
        expect(boxes.some((box) => box.props.borderStyle === 'round')).toBe(
            false,
        );
        await m.unmount();
    });
});
