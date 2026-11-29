/**
 * Mermaid source to a Unicode box-drawing diagram.
 * Wraps the vendored renderer and reports failure as null.
 */
import { renderMermaidASCII } from '../../vendor/beautiful-mermaid.js';

export function normalizeMermaid(source: string): string {
    const trimmed = source.trim();
    if (trimmed.includes('\n')) {
        return trimmed;
    }
    return trimmed
        .split(';')
        .map((statement) => statement.trim())
        .filter((statement) => statement.length > 0)
        .join('\n');
}

export function renderMermaid(source: string): string | null {
    try {
        const output = renderMermaidASCII(normalizeMermaid(source), {
            useAscii: false,
        });
        if (output.trim().length === 0) {
            return null;
        }
        return output;
    } catch {
        return null;
    }
}
