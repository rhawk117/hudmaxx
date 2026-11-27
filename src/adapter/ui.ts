/**
 * UI adapter: the one place the mods UI calls live. createUi captures the API
 * object so surfaces receive a small interface and never touch `$.ui` or the
 * element constructors directly.
 */
import type {
    ElementTable,
    EngineInterface,
    PaneOpenArgs,
    RenderChildren,
    RenderElement,
    ResolveInput,
    ToastOptions,
    UiOpenResult,
} from 'claude-code';

import { stripControl } from '../render/clean';

type TextWrap = 'truncate-end';

export interface ColoredSpan {
    text: string;
    color: string | null;
}

export interface Ui {
    elements: (e: ResolveInput) => ElementTable;
    line: (e: ResolveInput, spans: readonly ColoredSpan[]) => RenderElement;
    oneLine: (e: ResolveInput, spans: readonly ColoredSpan[]) => RenderElement;
    openPane: (args: PaneOpenArgs) => Promise<UiOpenResult>;
    toast: (text: string, options?: ToastOptions) => void;
    notice: (toolUseId: string, text: string) => void;
}

function cleanChildren(children: RenderChildren): RenderChildren {
    if (typeof children === 'string') {
        return stripControl(children);
    }
    if (Array.isArray(children)) {
        return children.map((child: RenderChildren) => cleanChildren(child));
    }
    return children;
}

export function createUi($: Pick<EngineInterface, 'ui'>): Ui {
    function elements(e: ResolveInput): ElementTable {
        const table = $.ui.resolve(e);
        const rawText = table.Text;
        function text(props: Parameters<typeof rawText>[0]): RenderElement {
            return rawText({
                ...props,
                children: cleanChildren(props.children),
            });
        }
        return { ...table, ['Text']: text };
    }

    function buildLine(
        e: ResolveInput,
        spans: readonly ColoredSpan[],
        wrap: TextWrap | null,
    ): RenderElement {
        const table = elements(e);
        const children = spans.map((span) => {
            const props: Parameters<typeof table.Text>[0] = {
                children: [span.text],
            };
            if (span.color !== null) {
                props.color = span.color;
            }
            if (wrap !== null) {
                props.wrap = wrap;
            }
            return table.Text(props);
        });
        return table.Box({ flexDirection: 'row', children });
    }

    function line(
        e: ResolveInput,
        spans: readonly ColoredSpan[],
    ): RenderElement {
        return buildLine(e, spans, null);
    }

    function oneLine(
        e: ResolveInput,
        spans: readonly ColoredSpan[],
    ): RenderElement {
        return buildLine(e, spans, 'truncate-end');
    }

    function openPane(args: PaneOpenArgs): Promise<UiOpenResult> {
        return $.ui.open(args);
    }

    function toast(text: string, options?: ToastOptions): void {
        $.ui.toast(stripControl(text), options);
    }

    function notice(toolUseId: string, text: string): void {
        $.ui.notice(toolUseId, stripControl(text));
    }

    return { elements, line, oneLine, openPane, toast, notice };
}
