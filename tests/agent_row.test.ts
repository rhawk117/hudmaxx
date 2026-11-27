/**
 * Agent row surface: agentRowCells by hand at four widths, agentTypeRole, then
 * the site mounted through the kit with props shaped like the generated type.
 */
import { describe, expect, mock, test } from 'claude-code/testing';

import { statusGlyph } from '../src/palette/glyphs';
import { agentRowCells, agentTypeRole } from '../src/surfaces/agent_row';
import type { AgentRowView } from '../src/surfaces/agent_row';

const VIEW: AgentRowView = {
    status: 'running',
    glyphs: 'unicode',
    name: 'survey the repo',
    type: 'Explore',
    model: 'claude-haiku-4-5',
    samples: [1, 4, 2, 8, 5, 9, 3, 7],
    contextPercent: 42,
    tool: 'Read',
    target: 'src/index.ts',
    elapsedMs: 75_000,
    cost: 0.0312,
};

function texts(columns: number): string[] {
    return agentRowCells(VIEW, columns).map((cell) => cell.text);
}

describe('agentTypeRole', () => {
    test('maps the built-in types and falls back to other', () => {
        expect(agentTypeRole('general-purpose')).toBe('agentGeneral');
        expect(agentTypeRole('Explore')).toBe('agentExplore');
        expect(agentTypeRole('Plan')).toBe('agentPlan');
        expect(agentTypeRole('custom-thing')).toBe('agentOther');
    });
});

describe('agentRowCells', () => {
    test('a wide row holds every cell in priority order', () => {
        const cells = agentRowCells(VIEW, 200);
        expect(cells).toHaveLength(8);
        expect(cells[0]?.text).toBe(statusGlyph('running', 'unicode'));
        expect(cells[1]?.role).toBe('agentExplore');
        expect(cells[3]?.text).toBe('1m15s');
        expect(cells[4]?.text).toBe('haiku-4-5');
        expect(cells[5]?.text).toBe('42%');
        expect(cells[7]?.text).toBe('$0.03');
    });

    test('narrower rows drop the lowest priority cells first', () => {
        const at144 = texts(144);
        const at110 = texts(110);
        const at80 = texts(80);
        expect(at144.length).toBeGreaterThanOrEqual(at110.length);
        expect(at110.length).toBeGreaterThanOrEqual(at80.length);
        expect(at80.join('  ').length).toBeLessThanOrEqual(80);
        expect(at80[0]).toBe(statusGlyph('running', 'unicode'));
    });

    test('a failed agent with no tool or model keeps the rest', () => {
        const cells = agentRowCells(
            {
                ...VIEW,
                status: 'failed',
                tool: null,
                target: null,
                model: null,
                cost: null,
                contextPercent: null,
            },
            200,
        );
        expect(cells[0]?.role).toBe('bad');
        expect(cells).toHaveLength(4);
    });
});

describe('registerAgentRow', () => {
    test('draws one row for a running agent', async ($, on) => {
        mock.clock(on);
        on('state.get', () => ({
            value: {
                value: [
                    {
                        id: 'a1',
                        name: 'survey',
                        type: 'Explore',
                        model: null,
                        startedAt: 1000,
                        endedAt: null,
                        currentTool: 'Grep',
                        currentTarget: 'needle',
                    },
                ],
                version: 1,
            },
        }));
        const m = await $.ui.mount({
            plugin: 'hudmaxx',
            surface: 'terminal',
            component: 'AgentRow',
            requestId: 'agent-a1',
            props: {
                id: 'a1',
                description: 'survey',
                type: 'Explore',
                status: 'running',
                kind: 'local_agent',
                taskStatus: 'running',
                label: 'survey',
                startTime: 1000,
                cwd: '/tmp',
                model: 'claude-haiku-4-5',
                contextWindowSize: 200_000,
                tokenCount: 50_000,
                tokenSamples: [1, 2, 3],
                cost: { usd: 0.5 },
                hasRow: true,
                rowIds: ['a1'],
                columns: 120,
                isHidden: false,
            },
            viewport: { columns: 120, rows: 20 },
        });
        expect(m.find({ type: 'Text', text: '  25%' })).toBeDefined();
        await m.drawn();
        await m.unmount();
    });
});
