/**
 * Bash commands as coloured cells: the command is cut to MAX_COMMAND, lexed,
 * and each span painted with the colour role its syntax role maps to.
 */
import { SYNTAX_COLOR } from '../palette/themes';
import type { ColorRole } from '../palette/themes';
import { stripControl } from './clean';
import type { Cell } from './layout';
import { lexBash } from './lex_bash';
import type { SpanRole } from './lex_bash';

/** A command longer than this is cut before it is lexed. */
export const MAX_COMMAND = 2000;

const PRIORITY = 1;

/** SYNTAX_COLOR plus the plain role, which paints as body text. */
export const SPAN_COLOR: Readonly<Record<SpanRole, ColorRole>> = {
    ...SYNTAX_COLOR,
    plain: 'text',
};

/**
 * The command as coloured cells. Joining the cell texts gives back the cut
 * command, each control character a space.
 */
export function bashCells(command: string): Cell[] {
    return lexBash(command.slice(0, MAX_COMMAND)).map((span) => ({
        text: stripControl(span.text),
        priority: PRIORITY,
        role: SPAN_COLOR[span.role],
    }));
}
