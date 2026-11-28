/**
 * Permission explainer: rows and title built by hand at four widths, the
 * holdsPending rule, then the box drawn by a probe hook and mounted through
 * the kit, which validates the tree and finds the texts.
 */
import { describe, expect, mock, test } from 'claude-code/testing';
import type { FoundElement } from 'claude-code/testing';

import { toolGlyph } from '../src/palette/glyphs';
import { resolveTheme } from '../src/palette/themes';
import { displayWidth } from '../src/render/width';
import {
    holdsPending,
    permissionRows,
    permissionTitle,
} from '../src/surfaces/permission_box';
import type {
    PendingCall,
    PermissionView,
} from '../src/surfaces/permission_box';

const WIDTHS = [80, 110, 144, 200];
const NOW = 1_000_000;
const LONG =
    'the engine asked because this command removes files under a path that no rule allows and no earlier answer covers, so a person decides';

const VIEW: PermissionView = {
    tool: 'Bash',
    summary: 'touch hello.txt',
    reason: 'the reason the engine gave for asking',
    rule: 'Bash(rm:*)',
    touches: ['hello.txt'],
    usesNetwork: false,
    risk: 'medium',
    seenCount: 3,
    seenLastAt: NOW - 720_000,
    agentName: 'engineer',
    now: NOW,
    glyphs: 'unicode',
};

function lines(view: PermissionView, columns: number): string[] {
    return permissionRows(view, columns).map((row) =>
        row.map((part) => part.text).join(''),
    );
}

function title(view: PermissionView, columns: number): string {
    return permissionTitle(view, columns)
        .map((part) => part.text)
        .join('');
}

describe('permissionRows', () => {
    test('one row per fact with a label column, the approval row last', () => {
        const rows = lines(VIEW, 80);
        expect(rows).toHaveLength(6);
        expect(rows[0]).toMatch(/^does {4}>_ Bash {3}touch hello\.txt$/);
        expect(rows[1]).toMatch(/^why {5}the reason/);
        expect(rows[2]).toBe('writes  hello.txt   network none   risk medium');
        expect(rows[3]).toMatch(
            /^seen {4}ran 3× this session · last 12m00s ago$/,
        );
        expect(rows[4]).toBe('caller  engineer');
        expect(rows[5]).toBe('Approval stays with Claude Code');
    });

    test('leaves out rows without data and keeps the last one', () => {
        const bare: PermissionView = {
            ...VIEW,
            reason: null,
            touches: [],
            seenCount: 0,
            seenLastAt: null,
            agentName: null,
        };
        const rows = lines(bare, 80);
        expect(rows).toEqual([
            'does    >_ Bash   touch hello.txt',
            'writes  network none   risk medium',
            'Approval stays with Claude Code',
        ]);
        expect(rows.join('')).not.toMatch(/null|NaN|undefined/);
    });

    test('seen without a last time drops only that cell', () => {
        const rows = lines({ ...VIEW, seenLastAt: null }, 80);
        expect(rows[3]).toBe('seen    ran 3× this session');
    });

    test('no row is wider than columns - 4 at four widths, long text cut', () => {
        const long: PermissionView = {
            ...VIEW,
            summary: LONG.repeat(2),
            reason: LONG.repeat(2),
            touches: Array.from(
                { length: 12 },
                (_unused, index) =>
                    `src/another/long/path/file_${String(index)}.ts`,
            ),
            usesNetwork: true,
            risk: 'high',
        };
        for (const columns of WIDTHS) {
            for (const row of lines(long, columns)) {
                expect(displayWidth(row)).toBeLessThanOrEqual(columns - 4);
            }
            const rows = lines(long, columns);
            expect(rows[0]).toContain('…');
            expect(rows[1]).toContain('…');
            expect(rows[2]).toMatch(/network yes {3}risk high$/);
            expect(rows[2]).toMatch(/\+\d/);
        }
    });

    test('paths that fit are listed whole, the rest counted', () => {
        const many: PermissionView = {
            ...VIEW,
            touches: ['a.ts', 'b.ts', 'c.ts'],
        };
        expect(lines(many, 80)[2]).toContain('a.ts, b.ts, c.ts');
        const wide = { ...VIEW, touches: ['x'.repeat(60), 'y'.repeat(60)] };
        expect(lines(wide, 80)[2]).toMatch(/^writes {2}\+2 {3}network/);
    });

    test('risk takes the ok, warn and bad colours', () => {
        const roles = (['low', 'medium', 'high'] as const).map((risk) => {
            const row = permissionRows({ ...VIEW, risk }, 80)[2] ?? [];
            return row.find((part) => part.text.startsWith('risk'))?.role;
        });
        expect(roles).toEqual(['ok', 'warn', 'bad']);
    });
});

describe('permissionTitle', () => {
    test('is exactly columns - 2 wide with the rule tail at four widths', () => {
        for (const columns of WIDTHS) {
            const line = title(VIEW, columns);
            expect(displayWidth(line)).toBe(columns - 2);
            expect(line).toMatch(
                /^─ ◆ why this needs you ─+ rule: Bash\(rm:\*\) → ask ─$/,
            );
        }
    });

    test('has no tail when the view names no rule', () => {
        for (const columns of WIDTHS) {
            const line = title({ ...VIEW, rule: null }, columns);
            expect(displayWidth(line)).toBe(columns - 2);
            expect(line).toMatch(/^─ ◆ why this needs you ─+$/);
        }
    });
});

describe('permission glyph setting', () => {
    test('the does row shows the nerd tool mark when the setting is nerd', () => {
        const view = { ...VIEW, tool: 'BashOutput' };
        const nerd = toolGlyph('BashOutput', 'nerd').glyph;
        const plain = toolGlyph('BashOutput', 'unicode').glyph;
        const text = lines({ ...view, glyphs: 'nerd' }, 80)[0] ?? '';
        expect(text).toContain(`${nerd} BashOutput`);
        expect(text).not.toContain(plain);
    });

    test('the does row shows the plain mark when the setting is unicode', () => {
        const view = { ...VIEW, tool: 'BashOutput' };
        const plain = toolGlyph('BashOutput', 'unicode').glyph;
        expect(lines(view, 80)[0]).toContain(`${plain} BashOutput`);
    });

    test('the title shows the nerd Agent mark for nerd and the plain one for unicode', () => {
        const nerd = toolGlyph('Agent', 'nerd').glyph;
        expect(title({ ...VIEW, glyphs: 'nerd' }, 80)).toContain(`${nerd} why`);
        expect(title(VIEW, 80)).toContain('◆ why');
    });
});

describe('holdsPending', () => {
    const pending = { toolUseId: 'u1' };

    function call(fields: {
        id: string;
        tool: string;
        isRunning: boolean;
    }): PendingCall {
        const { id, tool, isRunning } = fields;
        // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
        return { tool_use_id: id, tool, isRunning };
    }

    test('is true for a call with the pending id', () => {
        const calls = [call({ id: 'u1', tool: 'Bash', isRunning: false })];
        expect(holdsPending(pending, calls)).toBe(true);
    });

    test('falls back to a running wrapper call when none has the id', () => {
        const wrapper = call({ id: 'w', tool: 'REPL', isRunning: true });
        expect(holdsPending(pending, [wrapper])).toBe(true);
        expect(holdsPending(pending, [{ ...wrapper, tool: 'Code' }])).toBe(
            true,
        );
        expect(holdsPending(pending, [{ ...wrapper, isRunning: false }])).toBe(
            false,
        );
        expect(holdsPending(pending, [{ ...wrapper, tool: 'Bash' }])).toBe(
            false,
        );
        expect(holdsPending(pending, [])).toBe(false);
    });
});

describe('permissionBox mounted', () => {
    test('draws a red single border box and an absolute header, texts found', async ($, on) => {
        mock.clock(on);
        on('state.get', () => ({
            value: {
                value: {
                    pending: {
                        toolUseId: 't1',
                        tool: VIEW.tool,
                        touches: [...VIEW.touches],
                        usesNetwork: VIEW.usesNetwork,
                        risk: VIEW.risk,
                        agentId: null,
                        open: true,
                        summary: VIEW.summary,
                        reason: VIEW.reason,
                        rule: VIEW.rule,
                        askedAt: NOW,
                        seenCount: VIEW.seenCount,
                        seenLastAt: VIEW.seenLastAt,
                        agentName: VIEW.agentName,
                    },
                    approvals: 0,
                },
                version: 1,
            },
        }));
        for (const columns of WIDTHS) {
            const m = await $.ui.mount({
                plugin: 'hudmaxx',
                surface: 'terminal',
                component: 'ToolUse',
                requestId: `p${String(columns)}`,
                props: {
                    tool: 'Bash',
                    // eslint-disable-next-line @typescript-eslint/naming-convention -- tool_use_id is the engine's field name
                    tool_use_id: 't1',
                    input: {},
                    isRunning: true,
                    isErrored: false,
                    isInterrupted: false,
                },
                viewport: { columns, rows: 30 },
            });
            const root = (await m.drawn()) as unknown as FoundElement;
            const [row, box] = root.children as FoundElement[];
            expect(row).toBeDefined();
            const kids = box?.children as FoundElement[];
            expect(kids).toHaveLength(2);
            expect(kids[0]?.props.borderStyle).toBe('single');
            expect(kids[0]?.props.borderColor).toBe(
                resolveTheme('tokyo-night').colors.bad,
            );
            expect(kids[1]?.props).toMatchObject({
                position: 'absolute',
                top: 0,
                left: 1,
                width: columns - 2,
            });
            expect(
                await m.find({ type: 'Text', text: 'engineer' }),
            ).toBeDefined();
            expect(
                await m.find({
                    type: 'Text',
                    text: 'Approval stays with Claude Code',
                }),
            ).toBeDefined();
            await m.unmount();
        }
    });
});
