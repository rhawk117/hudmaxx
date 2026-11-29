/**
 * Permission rows: the ToolUse and ToolGroup compact rows draw the explainer
 * box when the open permission record belongs to a call they hold, and are
 * left alone for a closed record, another call's id or no record.
 */
import type { On } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

const APPROVAL = 'Approval stays with Claude Code';

function record(fields: { toolUseId: string; open: boolean }) {
    return {
        ...fields,
        tool: 'Bash',
        touches: ['hello.txt'],
        usesNetwork: false,
        risk: 'medium',
        agentId: null,
        summary: 'touch hello.txt',
        reason: 'no rule allows it',
        rule: null,
        askedAt: 0,
        seenCount: 0,
        seenLastAt: null,
        agentName: null,
    };
}

function stubPending(on: On, pending: ReturnType<typeof record> | null): void {
    mock.clock(on);
    on('state.get', () => ({
        value: {
            value: {
                pending,
                approvals: 0,
                feed: [],
                fingerprints: {},
                loop: null,
            },
            version: 1,
        },
    }));
}

const CALL = {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
    tool_use_id: 'u1',
    tool: 'Bash',
    input: { command: 'touch hello.txt' },
    isRunning: true,
    isErrored: false,
    isInterrupted: false,
};

async function mountRow(
    $: Engine,
    component: 'ToolUse' | 'ToolGroup',
    view: { isExpanded: boolean },
) {
    const { isExpanded } = view;
    const props =
        component === 'ToolUse'
            ? { ...CALL, isExpanded }
            : { calls: [CALL], isActive: true, isExpanded };
    return $.ui.mount({
        plugin: 'hudmaxx',
        surface: 'terminal',
        component,
        requestId: `${component}-${String(isExpanded)}`,
        props,
        viewport: { columns: 120, rows: 30 },
    });
}

const OPEN_RECORD = record({ toolUseId: 'u1', open: true });

const COMPONENTS = ['ToolUse', 'ToolGroup'] as const;

for (const component of COMPONENTS) {
    describe(component, () => {
        test('an open record for the held call draws the box', async ($, on) => {
            stubPending(on, OPEN_RECORD);
            const m = await mountRow($, component, { isExpanded: false });
            expect(
                await m.find({ type: 'Text', text: APPROVAL }),
            ).toBeDefined();
            expect(
                await m.find({ type: 'Text', text: 'touch hello.txt' }),
            ).toBeDefined();
            await m.drawn();
            await m.unmount();
        });

        test('a record that is not open draws no box', async ($, on) => {
            stubPending(on, record({ toolUseId: 'u1', open: false }));
            const m = await mountRow($, component, { isExpanded: false });
            expect(
                await m.find({ type: 'Text', text: APPROVAL }),
            ).toBeUndefined();
            await m.drawn();
            await m.unmount();
        });

        test('a record for another call draws no box', async ($, on) => {
            stubPending(on, record({ toolUseId: 'other', open: true }));
            const m = await mountRow($, component, { isExpanded: false });
            expect(
                await m.find({ type: 'Text', text: APPROVAL }),
            ).toBeUndefined();
            await m.drawn();
            await m.unmount();
        });

        test('no record draws no box', async ($, on) => {
            stubPending(on, null);
            const m = await mountRow($, component, { isExpanded: false });
            expect(
                await m.find({ type: 'Text', text: APPROVAL }),
            ).toBeUndefined();
            await m.drawn();
            await m.unmount();
        });
    });
}

describe('expanded rows', () => {
    test('an expanded ToolUse row draws no box', async ($, on) => {
        stubPending(on, OPEN_RECORD);
        const m = await mountRow($, 'ToolUse', { isExpanded: true });
        expect(await m.find({ type: 'Text', text: APPROVAL })).toBeUndefined();
        await m.drawn();
        await m.unmount();
    });

    test('an expanded ToolGroup draws no box', async ($, on) => {
        stubPending(on, OPEN_RECORD);
        const m = await mountRow($, 'ToolGroup', { isExpanded: true });
        expect(await m.find({ type: 'Text', text: APPROVAL })).toBeUndefined();
        await m.drawn();
        await m.unmount();
    });
});
