/**
 * Status line row 1: three spaced groups after the "model" label. Model
 * (glyph and name, id, effort, thinking, fast mode, version), git (branch
 * with its glyph, commits ahead, changed and untracked counts) and the pull request review state. Cells
 * drop one at a time by priority, the name, effort and branch last. Pure:
 * everything arrives in the view, and a fact that is missing drops its cell.
 */
import {
    MARKS,
    branchGlyph,
    statusGlyph,
    toolGlyph,
} from '../../palette/glyphs';
import type { GlyphSet, Status } from '../../palette/glyphs';
import type { ColorRole } from '../../palette/themes';
import { labelledRow } from '../../render/groups';
import type { Group } from '../../render/groups';
import type { Cell } from '../../render/layout';

import type { StatusView } from './index';

const LABEL = 'model';
const MODEL_ID = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/;

const PRIORITY = {
    name: 12,
    effort: 11,
    branch: 10,
    ahead: 8,
    changed: 7,
    untracked: 6,
    thinking: 5,
    modelId: 4,
    review: 3,
    fast: 2,
    version: 1,
} as const;

const GROUP_PRIORITY = { model: 3, git: 2, review: 1 } as const;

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

function capitalized(word: string): string {
    return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * "claude-sonnet-5-5" reads "Sonnet 5.5"; an id of another shape is its own
 * name and gets no separate id cell.
 */
function modelName(id: string): string | null {
    const match = MODEL_ID.exec(id);
    if (match === null) {
        return null;
    }
    const [, family = '', major = '', minor] = match;
    const version = minor === undefined ? major : `${major}.${minor}`;
    return `${capitalized(family)} ${version}`;
}

function currentModel(view: StatusView): string | null {
    const model = view.step.model ?? view.session.model;
    if (model === null || model === '') {
        return null;
    }
    return model;
}

function nameCell(id: string, glyphs: GlyphSet): Cell {
    const mark = toolGlyph('Agent', glyphs).glyph;
    const name = modelName(id) ?? id;
    return { text: `${mark} ${name}`, priority: PRIORITY.name, role: 'accent' };
}

function idCell(id: string): Cell | null {
    if (modelName(id) === null) {
        return null;
    }
    return { text: id, priority: PRIORITY.modelId, role: 'dim' };
}

function effortCell(view: StatusView): Cell | null {
    const { effort } = view.step;
    if (effort === null || effort === '') {
        return null;
    }
    return {
        text: `effort ${effort}`,
        priority: PRIORITY.effort,
        role: 'info',
    };
}

function thinkingCell(view: StatusView): Cell {
    const text = view.step.isThinking ? 'thinking on' : 'thinking off';
    const role = view.step.isThinking ? 'note' : 'dim';
    return { text, priority: PRIORITY.thinking, role };
}

function fastCell(view: StatusView): Cell | null {
    const { isFastMode } = view.session;
    if (isFastMode === null) {
        return null;
    }
    const role = isFastMode ? 'warning' : 'dim';
    const text = isFastMode ? 'fast on' : 'fast off';
    return { text, priority: PRIORITY.fast, role };
}

function versionCell(view: StatusView): Cell | null {
    const { version } = view.session;
    if (version === null || version === '') {
        return null;
    }
    return { text: `v${version}`, priority: PRIORITY.version, role: 'dim' };
}

function modelCells(view: StatusView): Cell[] {
    const id = currentModel(view);
    const cells = [
        id === null ? null : nameCell(id, view.glyphs),
        id === null ? null : idCell(id),
        effortCell(view),
        thinkingCell(view),
        fastCell(view),
        versionCell(view),
    ];
    return cells.filter((cell): cell is Cell => cell !== null);
}

function branchCell(
    branch: string | null,
    isDirty: boolean | null,
    glyphs: GlyphSet,
): Cell | null {
    if (branch === null || branch === '') {
        return null;
    }
    const role = isDirty === true ? 'warn' : 'text';
    const text = `${branchGlyph(glyphs)} ${branch}`;
    return { text, priority: PRIORITY.branch, role };
}

function aheadCell(ahead: number | null): Cell | null {
    if (ahead === null || ahead <= 0) {
        return null;
    }
    const text = `${MARKS.ahead}${String(ahead)}`;
    return { text, priority: PRIORITY.ahead, role: 'text' };
}

function countCell(
    mark: string,
    count: number | null,
    priority: number,
): Cell | null {
    if (count === null || count <= 0) {
        return null;
    }
    return { text: `${mark}${String(count)}`, priority, role: 'warn' };
}

function gitCells(view: StatusView): Cell[] {
    const { branch, ahead, isDirty, changed, untracked } = view.git;
    const cells = [
        branchCell(branch, isDirty, view.glyphs),
        aheadCell(ahead),
        countCell(MARKS.changed, changed, PRIORITY.changed),
        countCell(MARKS.untracked, untracked, PRIORITY.untracked),
    ];
    return cells.filter((cell): cell is Cell => cell !== null);
}

function reviewCell(view: StatusView): Cell | null {
    const { prState } = view.git;
    if (prState === null) {
        return null;
    }
    const look = REVIEW_LOOKS.get(prState);
    if (look === undefined) {
        const text = prState.toLowerCase();
        return { text, priority: PRIORITY.review, role: 'dim' };
    }
    const mark = statusGlyph(look.status, view.glyphs);
    const text = `PR ${mark} ${look.label}`;
    return { text, priority: PRIORITY.review, role: look.role };
}

export function buildIdentityRow(view: StatusView, columns: number): Cell[] {
    const groups: Group[] = [
        { cells: modelCells(view), priority: GROUP_PRIORITY.model },
        { cells: gitCells(view), priority: GROUP_PRIORITY.git },
        {
            cells: [reviewCell(view)].filter((cell) => cell !== null),
            priority: GROUP_PRIORITY.review,
        },
    ];
    return labelledRow(LABEL, groups, columns);
}
