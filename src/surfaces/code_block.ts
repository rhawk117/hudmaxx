/**
 * Code block surface: draws a fenced block with a header row (language or
 * path, line count) above the source with line numbers on. A block with no
 * language, or a source over MAX_SOURCE_CHARS, is left to the engine. The
 * render hook only reads state and builds the tree.
 */
import type { EngineInterface, On } from 'claude-code';

import { createState } from '../adapter/state';
import type { HudState as State } from '../adapter/state';
import { createUi } from '../adapter/ui';
import type { Ui } from '../adapter/ui';
import { MARKS } from '../palette/glyphs';
import { resolveTheme } from '../palette/themes';
import type { Theme } from '../palette/themes';
import { lexBash } from '../render/lex_bash';
import type { Span } from '../render/lex_bash';
import { renderMermaid } from '../render/mermaid';
import type { ColoredSpan } from '../adapter/ui';
import type { HudConfig } from '../signals/config';
import { MERMAID_LANGUAGE, mermaidKey } from '../signals/fingerprint';

export const MAX_SOURCE_CHARS = 20000;

const PATH_SEPARATOR = ':';
const FIRST_LINE = 1;
const BASH_LANGUAGES = new Set(['bash', 'sh', 'zsh', 'shell']);
const DIFF_LANGUAGES = new Set(['diff', 'patch']);
const FILE_HEADER = /^(?:diff --git |index |--- |\+\+\+ )/u;
const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/mu;

export interface DiffColors {
    text: string;
    dim: string;
    ok: string;
    bad: string;
}

interface CodeDeps {
    state: State;
    ui: Ui;
}

interface CodeProps {
    language: string;
    source: string;
    isClosed: boolean;
}

function createDeps($: EngineInterface): CodeDeps {
    return { state: createState($), ui: createUi($) };
}

function countLines(source: string): number {
    const trimmed = source.endsWith('\n') ? source.slice(0, -1) : source;
    return trimmed.split('\n').length;
}

export function codeHeader(language: string, source: string): string {
    const count = countLines(source);
    const lines = count === 1 ? '1 line' : `${String(count)} lines`;
    return `${language} ${MARKS.dot} ${lines}`;
}

export function isDiffLanguage(language: string): boolean {
    return DIFF_LANGUAGES.has(language.toLowerCase());
}

export function isUnifiedDiff(source: string): boolean {
    return HUNK_HEADER.test(source);
}

function diffLineColor(line: string, colors: DiffColors): string {
    if (line.startsWith('@@') || FILE_HEADER.test(line)) {
        return colors.dim;
    }
    if (line.startsWith('+')) {
        return colors.ok;
    }
    if (line.startsWith('-')) {
        return colors.bad;
    }
    return colors.text;
}

export function isDiffBlock(language: string, source: string): boolean {
    if (isDiffLanguage(language)) {
        return true;
    }
    if (isBashLanguage(language)) {
        return false;
    }
    return isUnifiedDiff(source);
}

/**
 * Pure drawing of a diff: one row of coloured spans per source line, a dim
 * line number gutter first. Hunk and file header lines draw dim wherever
 * they appear; a block with no hunk header still colours + and - lines.
 */
export function diffRows(source: string, colors: DiffColors): ColoredSpan[][] {
    const trimmed = source.endsWith('\n') ? source.slice(0, -1) : source;
    const lines = trimmed.split('\n');
    const width = String(lines.length).length;
    return lines.map((line, index) => {
        const lineColor = diffLineColor(line, colors);
        const gutter = String(index + FIRST_LINE).padStart(width, ' ');
        return [
            { text: `${gutter} `, color: colors.dim },
            {
                text: line === '' ? ' ' : line,
                color: lineColor,
            },
        ];
    });
}

export function isBashLanguage(language: string): boolean {
    return BASH_LANGUAGES.has(language.toLowerCase());
}

function spanColor(span: Span, theme: Theme): string {
    if (span.role === 'plain') {
        return theme.colors.text;
    }
    return theme.syntax[span.role];
}

/**
 * Pure drawing of a bash block: the lexer's spans cut at newlines into one
 * row per source line, a dim line number gutter first. Joining the row
 * texts after the gutters gives back the source.
 */
export function bashRows(source: string, theme: Theme): ColoredSpan[][] {
    const trimmed = source.endsWith('\n') ? source.slice(0, -1) : source;
    const lines: ColoredSpan[][] = [[]];
    for (const span of lexBash(trimmed)) {
        const color = spanColor(span, theme);
        const parts = span.text.split('\n');
        parts.forEach((part, index) => {
            if (index > 0) {
                lines.push([]);
            }
            if (part !== '') {
                lines.at(-1)?.push({ text: part, color });
            }
        });
    }
    const width = String(lines.length).length;
    return lines.map((row, index) => {
        const gutter = String(index + FIRST_LINE).padStart(width, ' ');
        const body = row.length === 0 ? [{ text: ' ', color: null }] : row;
        return [{ text: `${gutter} `, color: theme.colors.dim }, ...body];
    });
}

function splitLanguage(info: string): { language: string; label: string } {
    const at = info.indexOf(PATH_SEPARATOR);
    if (at <= 0 || at === info.length - 1) {
        return { language: info, label: info };
    }
    return { language: info.slice(0, at), label: info.slice(at + 1) };
}

function isMermaid(language: string): boolean {
    return language.toLowerCase() === MERMAID_LANGUAGE;
}

interface MermaidView {
    theme: Theme;
    source: string;
    cached: string | undefined;
}

function drawMermaid(
    e: Parameters<Ui['elements']>[0],
    ui: Ui,
    view: MermaidView,
): ReturnType<Ui['line']> {
    const elements = ui.elements(e);
    const diagram = renderMermaid(view.source) ?? view.cached ?? null;
    const kind = diagram === null ? 'source' : 'diagram';
    const header = ui.line(e, [
        { text: MERMAID_LANGUAGE, color: view.theme.colors.accent },
        { text: ` ${MARKS.dot} ${kind}`, color: view.theme.colors.dim },
    ]);
    if (diagram === null) {
        const code = elements.Code({
            source: view.source,
            language: MERMAID_LANGUAGE,
        });
        return elements.Box({
            flexDirection: 'column',
            children: [header, code],
        });
    }
    const rows = diagram
        .split('\n')
        .map((row) => elements.Text({ children: [row] }));
    return elements.Box({
        flexDirection: 'column',
        children: [header, ...rows],
    });
}

export function registerCodeBlock(on: On, config: HudConfig): void {
    on('ui.render', { component: 'CodeBlock' }, async ($, e, next) => {
        const props: CodeProps = e.props;
        if (props.language === '' || props.source.length > MAX_SOURCE_CHARS) {
            return next(e);
        }
        const { ui, state } = createDeps($);
        const theme = resolveTheme(config.theme);
        if (isMermaid(props.language) && props.isClosed) {
            const cache = await state.mermaid.get();
            return drawMermaid(e, ui, {
                theme,
                source: props.source,
                cached: cache[mermaidKey(props.source)],
            });
        }
        const elements = ui.elements(e);
        const { language, label } = splitLanguage(props.language);
        const header = codeHeader(label, props.source);
        const labelEnd = label.length;
        const headerLine = ui.line(e, [
            { text: header.slice(0, labelEnd), color: theme.colors.accent },
            { text: header.slice(labelEnd), color: theme.colors.dim },
        ]);
        if (isDiffBlock(language, props.source)) {
            const rows = diffRows(props.source, theme.colors).map((spans) =>
                ui.oneLine(e, spans),
            );
            return elements.Box({
                flexDirection: 'column',
                children: [headerLine, ...rows],
            });
        }
        if (isBashLanguage(language)) {
            const rows = bashRows(props.source, theme).map((spans) =>
                ui.oneLine(e, spans),
            );
            return elements.Box({
                flexDirection: 'column',
                children: [headerLine, ...rows],
            });
        }
        return elements.Box({
            flexDirection: 'column',
            children: [
                headerLine,
                elements.Code({
                    source: props.source,
                    language,
                    startLine: FIRST_LINE,
                    format: 'source',
                }),
            ],
        });
    });
}
