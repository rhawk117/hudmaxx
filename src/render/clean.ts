/**
 * Control-character cleaning for untrusted text. The engine refuses a Text
 * child that holds an escape sequence, a bell, NUL, DEL, backspace or a C1
 * control; tool output, errors, paths and names all pass through here first.
 */

const ESC = '\u001b';
const BEL = '\u0007';
const CSI_START = '[';
const OSC_START = ']';
const CSI_FINAL_MIN = 0x40;
const CSI_FINAL_MAX = 0x7e;
const TWO_CHAR_MIN = 0x40;
const TWO_CHAR_MAX = 0x5f;
const SPACE = ' ';
const C0_END = 0x20;
const DEL = 0x7f;
const C1_END = 0x9f;
const PAIR = 2;

function isControl(code: number): boolean {
    return code < C0_END || (code >= DEL && code <= C1_END);
}

function csiEnd(text: string, from: number): number {
    let index = from;
    while (index < text.length) {
        const code = text.charCodeAt(index);
        index += 1;
        if (code >= CSI_FINAL_MIN && code <= CSI_FINAL_MAX) {
            return index;
        }
    }
    return index;
}

function oscEnd(text: string, from: number): number {
    let index = from;
    while (index < text.length) {
        if (text[index] === BEL) {
            return index + 1;
        }
        if (text[index] === ESC && text[index + 1] === '\\') {
            return index + PAIR;
        }
        index += 1;
    }
    return index;
}

function escapeEnd(text: string, escIndex: number): number {
    const kind = text[escIndex + 1];
    if (kind === CSI_START) {
        return csiEnd(text, escIndex + PAIR);
    }
    if (kind === OSC_START) {
        return oscEnd(text, escIndex + PAIR);
    }
    const code = text.charCodeAt(escIndex + 1);
    if (code >= TWO_CHAR_MIN && code <= TWO_CHAR_MAX) {
        return escIndex + PAIR;
    }
    return escIndex + 1;
}

/**
 * Removes whole escape sequences, turns every other control character into
 * one space and collapses the runs of spaces that turns up.
 */
export function stripControl(text: string): string {
    let out = '';
    let index = 0;
    while (index < text.length) {
        const char = text[index] ?? '';
        if (char === ESC) {
            index = escapeEnd(text, index);
            continue;
        }
        const isCtl = isControl(text.charCodeAt(index));
        index += 1;
        if (!isCtl) {
            out += char;
        } else if (!out.endsWith(SPACE)) {
            out += SPACE;
        }
    }
    return out;
}
