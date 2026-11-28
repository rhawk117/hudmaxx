/**
 * Thinking block: the engine's thought text (an AssistantMessage with
 * isSummary) drawn on a lavender rail under a heading that counts its words
 * and lines. A thought longer than FOLD_AT wrapped lines shows its first line
 * and a folded-lines note. The engine gives no view or expanded flag, so the
 * fold holds in every view.
 */
import type { EngineInterface, RenderElement, ResolveInput } from 'claude-code';

import { createUi } from '../adapter/ui';
import type { ColoredSpan, Ui } from '../adapter/ui';
import { MARKS, thoughtGlyph } from '../palette/glyphs';
import type { GlyphSet } from '../palette/glyphs';
import type { ColorRole, Theme } from '../palette/themes';
import { stripControl } from '../render/clean';
import type { Cell } from '../render/layout';
import { resolveTheme } from '../palette/themes';
import { displayWidth } from '../render/width';
import type { HudConfig } from '../signals/config';

const RAIL = '▏ ';
const OPEN = '▾';
const FOLDED = '▸';
const FOLD_RULE = '┄';
const FOLD_AT = 3;
const PRIORITY = 0;
const FALLBACK_COLUMNS = 80;
const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const SEPARATOR = ` ${MARKS.dot} `;
const TRAILING = /[.,;!?)]+$/u;
const CODE_PATTERNS = [
    /^`[^`]+`$/u,
    /^[\w./-]+:\d+$/u,
    /^[\w.-]*\/[\w./-]+$/u,
    /^[a-z]+[A-Z][A-Za-z0-9]*$/u,
];

export interface ThinkingInput {
    text: string;
    columns: number;
    glyphs: GlyphSet;
}

export interface ThinkingView extends ThinkingInput {
    theme: Theme;
}

function plainCell(text: string, role: ColorRole): Cell {
    return { text, priority: PRIORITY, role };
}

function italicCell(text: string, role: ColorRole): Cell {
    return { text, priority: PRIORITY, role, italic: true };
}

function plural(count: number, noun: string): string {
    return `${String(count)} ${noun}${count === 1 ? '' : 's'}`;
}

/** True for a path, a file:line, a backticked name or a camelCase name. */
export function isCode(word: string): boolean {
    const bare = word.replace(TRAILING, '');
    return CODE_PATTERNS.some((pattern) => pattern.test(bare));
}

function sliceWidth(text: string, width: number): string {
    let out = '';
    for (const { segment } of GRAPHEMES.segment(text)) {
        if (out !== '' && displayWidth(out + segment) > width) {
            break;
        }
        out += segment;
    }
    return out;
}

function splitLong(word: string, width: number): string[] {
    const parts: string[] = [];
    let rest = word;
    while (displayWidth(rest) > width) {
        const head = sliceWidth(rest, width);
        parts.push(head);
        rest = rest.slice(head.length);
    }
    parts.push(rest);
    return parts;
}

function wrapLine(line: string, width: number): string[] {
    const rows: string[] = [];
    let current = '';
    const words = line
        .split(' ')
        .filter((word) => word !== '')
        .flatMap((word) => splitLong(word, width));
    for (const word of words) {
        const next = current === '' ? word : `${current} ${word}`;
        if (displayWidth(next) <= width) {
            current = next;
            continue;
        }
        rows.push(current);
        current = word;
    }
    if (current !== '') {
        rows.push(current);
    }
    return rows;
}

/** The thought as wrapped lines, each control character a space. */
export function wrapThought(text: string, width: number): string[] {
    return text
        .split('\n')
        .map((line) => stripControl(line).trim())
        .flatMap((line) => wrapLine(line, width));
}

function bodyRow(line: string): Cell[] {
    const cells: Cell[] = [plainCell(RAIL, 'lavender')];
    for (const [index, word] of line.split(' ').entries()) {
        const role: ColorRole = isCode(word) ? 'accent' : 'lavender';
        const last = cells.at(-1);
        if (index > 0 && last?.role === role) {
            last.text += ` ${word}`;
            continue;
        }
        cells.push(italicCell(index === 0 ? word : ` ${word}`, role));
    }
    return cells;
}

function headingRow(lines: number, words: number, glyphs: GlyphSet): Cell[] {
    const arrow = lines > FOLD_AT ? FOLDED : OPEN;
    const counts = [plural(words, 'word'), plural(lines, 'line')];
    return [
        plainCell(`${arrow} ${thoughtGlyph(glyphs)} `, 'lavender'),
        italicCell('thought', 'lavender'),
        italicCell(`${SEPARATOR}${counts.join(SEPARATOR)}`, 'dim'),
    ];
}

function foldRow(hidden: number): Cell[] {
    const note = `${FOLD_RULE} ${plural(hidden, 'more line')} folded`;
    return [
        plainCell(RAIL, 'lavender'),
        italicCell(`${note}${SEPARATOR}ctrl+o to unfold`, 'dim'),
    ];
}

/** The heading, the shown lines and the fold note; none for an empty thought. */
export function thinkingRows(input: ThinkingInput): Cell[][] {
    const lines = wrapThought(input.text, input.columns - displayWidth(RAIL));
    if (lines.length === 0) {
        return [];
    }
    const words = lines.join(' ').split(' ').length;
    const isFolded = lines.length > FOLD_AT;
    const shown = isFolded ? lines.slice(0, 1) : lines;
    const fold = isFolded ? [foldRow(lines.length - 1)] : [];
    return [
        headingRow(lines.length, words, input.glyphs),
        ...shown.map((line) => bodyRow(line)),
        ...fold,
    ];
}

function paint(cells: readonly Cell[], theme: Theme): ColoredSpan[] {
    return cells.map((entry) => ({
        text: entry.text,
        color: theme.colors[entry.role],
        italic: entry.italic === true,
    }));
}

/** The drawn block, or null when the thought is empty. */
export function drawThinking(
    ui: Ui,
    e: ResolveInput,
    view: ThinkingView,
): RenderElement | null {
    const rows = thinkingRows(view);
    if (rows.length === 0) {
        return null;
    }
    return ui.elements(e).Box({
        flexDirection: 'column',
        children: rows.map((row) => ui.oneLine(e, paint(row, view.theme))),
    });
}

type SummaryEvent = ResolveInput & {
    props: { text: string };
    viewport?: { columns: number };
};

/** The AssistantMessage summary site: the thinking block, or null if empty. */
export function drawSummary(
    $: Pick<EngineInterface, 'ui'>,
    e: SummaryEvent,
    config: HudConfig,
): RenderElement | null {
    return drawThinking(createUi($), e, {
        text: e.props.text,
        columns: e.viewport?.columns ?? FALLBACK_COLUMNS,
        glyphs: config.glyphs,
        theme: resolveTheme(config.theme),
    });
}
