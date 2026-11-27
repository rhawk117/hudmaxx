/**
 * UI adapter: the one place the mods UI calls live. createUi captures the API
 * object so surfaces receive a small interface and never touch `$.ui` or the
 * element constructors directly.
 */
import type {
    ElementTable,
    EngineInterface,
    PaneOpenArgs,
    RenderElement,
    ResolveInput,
    ToastOptions,
    UiOpenResult,
} from 'claude-code';

export interface ColoredSpan {
    text: string;
    color: string | null;
}

export interface Ui {
    elements: (e: ResolveInput) => ElementTable;
    line: (e: ResolveInput, spans: readonly ColoredSpan[]) => RenderElement;
    openPane: (args: PaneOpenArgs) => Promise<UiOpenResult>;
    toast: (text: string, options?: ToastOptions) => void;
    notice: (toolUseId: string, text: string) => void;
}

export function createUi($: Pick<EngineInterface, 'ui'>): Ui {
    function elements(e: ResolveInput): ElementTable {
        return $.ui.resolve(e);
    }

    function line(
        e: ResolveInput,
        spans: readonly ColoredSpan[],
    ): RenderElement {
        const table = $.ui.resolve(e);
        const children = spans.map((span) => {
            if (span.color === null) {
                return table.Text({ children: [span.text] });
            }
            return table.Text({ color: span.color, children: [span.text] });
        });
        return table.Box({ flexDirection: 'row', children });
    }

    function openPane(args: PaneOpenArgs): Promise<UiOpenResult> {
        return $.ui.open(args);
    }

    function toast(text: string, options?: ToastOptions): void {
        $.ui.toast(text, options);
    }

    function notice(toolUseId: string, text: string): void {
        $.ui.notice(toolUseId, text);
    }

    return { elements, line, openPane, toast, notice };
}
