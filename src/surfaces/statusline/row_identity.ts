/**
 * Status line row 1: model, branch, effort, thinking, fast mode, pull request
 * review state and version. Pure: everything arrives in the view, and a fact
 * that is missing drops its cell.
 */
import { statusGlyph } from '../../palette/glyphs';
import type { GlyphSet, Status } from '../../palette/glyphs';
import type { ColorRole } from '../../palette/themes';
import { fitSegments } from '../../render/layout';
import type { Cell } from '../../render/layout';

import type { StatusView } from './index';

const SEPARATOR = '  ';
const DIRTY_MARK = '*';
const AHEAD_MARK = '↑';

const PRIORITY = {
    model: 7,
    branch: 6,
    effort: 5,
    thinking: 4,
    fast: 3,
    review: 2,
    version: 1,
} as const;

interface ReviewLook {
    label: string;
    status: Status;
    role: ColorRole;
}

const REVIEW_LOOKS = new Map<string, ReviewLook>([
    ['APPROVED', { label: 'approved', status: 'ok', role: 'ok' }],
    ['CHANGES_REQUESTED', { label: 'changes', status: 'failed', role: 'bad' }],
    ['REVIEW_REQUIRED', { label: 'review', status: 'waiting', role: 'warn' }],
]);

function modelCell(view: StatusView): Cell | null {
    const model = view.step.model ?? view.session.model;
    if (model === null || model === '') {
        return null;
    }
    return { text: model, priority: PRIORITY.model, role: 'accent' };
}

function branchCell(view: StatusView): Cell | null {
    const { branch, ahead, isDirty } = view.git;
    if (branch === null || branch === '') {
        return null;
    }
    let text = branch;
    if (ahead !== null && ahead > 0) {
        text += `${AHEAD_MARK}${String(ahead)}`;
    }
    if (isDirty === true) {
        text += DIRTY_MARK;
    }
    const role = isDirty === true ? 'warn' : 'text';
    return { text, priority: PRIORITY.branch, role };
}

function effortCell(view: StatusView): Cell | null {
    const { effort } = view.step;
    if (effort === null || effort === '') {
        return null;
    }
    return { text: effort, priority: PRIORITY.effort, role: 'info' };
}

function thinkingCell(view: StatusView): Cell {
    const text = view.step.isThinking ? 'think on' : 'think off';
    const role = view.step.isThinking ? 'note' : 'dim';
    return { text, priority: PRIORITY.thinking, role };
}

function fastCell(view: StatusView): Cell | null {
    if (view.session.isFastMode !== true) {
        return null;
    }
    return { text: 'fast', priority: PRIORITY.fast, role: 'warning' };
}

function reviewText(look: ReviewLook, glyphs: GlyphSet): string {
    return `${statusGlyph(look.status, glyphs)} ${look.label}`;
}

function reviewCell(view: StatusView): Cell | null {
    const { prState } = view.git;
    if (prState === null) {
        return null;
    }
    const look = REVIEW_LOOKS.get(prState);
    if (look === undefined) {
        return {
            text: prState.toLowerCase(),
            priority: PRIORITY.review,
            role: 'dim',
        };
    }
    return {
        text: reviewText(look, view.glyphs),
        priority: PRIORITY.review,
        role: look.role,
    };
}

function versionCell(view: StatusView): Cell | null {
    const { version } = view.session;
    if (version === null || version === '') {
        return null;
    }
    return { text: `v${version}`, priority: PRIORITY.version, role: 'dim' };
}

export function buildIdentityRow(view: StatusView, columns: number): Cell[] {
    const cells = [
        modelCell(view),
        branchCell(view),
        effortCell(view),
        thinkingCell(view),
        fastCell(view),
        reviewCell(view),
        versionCell(view),
    ].filter((cell): cell is Cell => cell !== null);
    return fitSegments(cells, columns, SEPARATOR);
}
