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
import { renderMermaid } from '../render/mermaid';
import type { HudConfig } from '../signals/config';
import { fingerprint } from '../signals/fingerprint';

export const MAX_SOURCE_CHARS = 20000;

const PATH_SEPARATOR = ':';
const FIRST_LINE = 1;
const DIFF_LANGUAGES = new Set(['diff', 'patch']);
const MERMAID_LANGUAGE = 'mermaid';
const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/mu;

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

function splitLanguage(info: string): { language: string; label: string } {
    const at = info.indexOf(PATH_SEPARATOR);
    if (at <= 0 || at === info.length - 1) {
        return { language: info, label: info };
    }
    return { language: info.slice(0, at), label: info.slice(at + 1) };
}

export function mermaidKey(source: string): string {
    return fingerprint(MERMAID_LANGUAGE, source);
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
        const isDiff = isDiffLanguage(language) && isUnifiedDiff(props.source);
        const labelEnd = label.length;
        return elements.Box({
            flexDirection: 'column',
            children: [
                ui.line(e, [
                    {
                        text: header.slice(0, labelEnd),
                        color: theme.colors.accent,
                    },
                    { text: header.slice(labelEnd), color: theme.colors.dim },
                ]),
                elements.Code({
                    source: props.source,
                    language,
                    startLine: FIRST_LINE,
                    format: isDiff ? 'diff' : 'source',
                }),
            ],
        });
    });
}
