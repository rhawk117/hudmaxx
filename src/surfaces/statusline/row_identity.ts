/**
 * Status line model row: three groups, then a fourth from 144 columns. Model
 * (glyph and name, effort, thinking), git (branch, commits ahead, changed and
 * untracked counts), the pull request review state, and the model id, fast
 * mode and version. Pure: everything arrives in the view, and a fact that is
 * missing is left out.
 */
import {
    MARKS,
    branchGlyph,
    statusGlyph,
    toolGlyph,
} from '../../palette/glyphs';
import type { GlyphSet, Status } from '../../palette/glyphs';
import type { ColorRole } from '../../palette/themes';
import type { Cell } from '../../render/layout';

import { dotted, span, spaced } from './grid';
import type { Group } from './grid';
import type { StatusView } from './view';
import { TOOL } from '../../signals/tool_names';

const MODEL_ID = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/;

interface ReviewLook {
    label: string;
    status: Status;
    role: ColorRole;
}

const REVIEW_LOOKS = new Map<string, ReviewLook>([
    ['APPROVED', { label: 'approved', status: 'ok', role: 'ok' }],
    ['CHANGES_REQUESTED', { label: 'changes', status: 'failed', role: 'bad' }],
    ['REVIEW_REQUIRED', { label: 'pending', status: 'waiting', role: 'warn' }],
]);

function capitalized(word: string): string {
    return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * "claude-sonnet-5-5" reads "Sonnet 5.5"; an id of another shape is its own
 * name and gets no separate id fact.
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

function nameFact(id: string, glyphs: GlyphSet): Cell[] {
    const mark = toolGlyph(TOOL.agent, glyphs).glyph;
    const name = modelName(id) ?? id;
    return [{ ...span(`${mark} ${name}`, 'accent'), bold: true }];
}

function effortFact(view: StatusView): Cell[] | null {
    const { effort } = view.step;
    if (effort === null || effort === '') {
        return null;
    }
    return [span(effort, 'info')];
}

function thinkingFact(view: StatusView): Cell[] {
    if (view.step.isThinking) {
        return [span('thinking ', 'dim'), span('on', 'note')];
    }
    return [span('thinking off', 'dim')];
}

function modelGroup(view: StatusView): Group {
    const id = currentModel(view);
    const facts = [
        id === null ? null : nameFact(id, view.glyphs),
        effortFact(view),
        thinkingFact(view),
    ];
    return dotted(facts.filter((fact) => fact !== null));
}

function branchFact(view: StatusView): Cell[] | null {
    const { branch } = view.git;
    if (branch === null || branch === '') {
        return null;
    }
    return [span(`${branchGlyph(view.glyphs)} ${branch}`, 'ok')];
}

function aheadFact(ahead: number | null): Cell[] | null {
    if (ahead === null || ahead <= 0) {
        return null;
    }
    return [span(`${MARKS.ahead}${String(ahead)}`, 'text')];
}

function countFact(mark: string, count: number | null): Cell[] | null {
    if (count === null || count <= 0) {
        return null;
    }
    return [span(`${mark}${String(count)}`, 'warn')];
}

function gitGroup(view: StatusView): Group {
    const { ahead, changed, untracked } = view.git;
    const facts = [
        branchFact(view),
        aheadFact(ahead),
        countFact(MARKS.changed, changed),
        countFact(MARKS.untracked, untracked),
    ];
    return spaced(facts.filter((fact) => fact !== null));
}

function prLead(prNumber: number | null): Cell[] {
    if (prNumber === null) {
        return [];
    }
    return [span(`#${String(prNumber)} `, 'text')];
}

function reviewGroup(view: StatusView): Group {
    const { prState, prNumber } = view.git;
    const lead = prLead(prNumber);
    if (prState === null && prNumber === null) {
        return [];
    }
    if (prState === null) {
        return [span('PR ', 'dim'), ...lead];
    }
    const look = REVIEW_LOOKS.get(prState);
    if (look === undefined) {
        return [
            span('PR ', 'dim'),
            ...lead,
            span(prState.toLowerCase(), 'dim'),
        ];
    }
    const mark = statusGlyph(look.status, view.glyphs);
    return [
        span('PR ', 'dim'),
        ...lead,
        span(mark, look.role),
        span(` review ${look.label}`, 'dim'),
    ];
}

function fastFact(view: StatusView): Cell[] | null {
    const { isFastMode } = view.session;
    if (isFastMode === null) {
        return null;
    }
    if (isFastMode) {
        return [span('fast on', 'warning')];
    }
    return [span('fast off', 'dim')];
}

function idFact(view: StatusView): Cell[] | null {
    const id = currentModel(view);
    if (id === null || modelName(id) === null) {
        return null;
    }
    return [span(id, 'dim')];
}

function versionFact(view: StatusView): Cell[] | null {
    const { version } = view.session;
    if (version === null || version === '') {
        return null;
    }
    return [span(`v${version}`, 'dim')];
}

function detailGroup(view: StatusView): Group {
    const facts = [idFact(view), fastFact(view), versionFact(view)];
    return dotted(facts.filter((fact) => fact !== null));
}

export function buildIdentityRow(view: StatusView): Group[] {
    return [
        modelGroup(view),
        gitGroup(view),
        reviewGroup(view),
        detailGroup(view),
    ];
}
