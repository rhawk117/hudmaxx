/**
 * Fail-safe scan for commands longer than the explainer's analysis window.
 * Looks at the whole command for high-risk starters and never under-rates.
 */
export interface LongScan {
    risk: 'medium' | 'high';
    reason: string;
    usesNetwork: boolean;
}

const MAX_RISKY_HITS = 64;
const MAX_HIT_LENGTH = 4096;
const STARTERS = new RegExp(
    `(?<![^\\s;|&(])(?:sudo|rm|dd|shred|mkfs\\S*|git|find|chmod|chown)\\s[^\\n;|&]{0,${String(MAX_HIT_LENGTH)}}`,
    'g',
);
const RISKY_WORD =
    /^(?:rm|sudo|dd|shred|mkfs\S*|chmod|chown|find)(?:\s|$)|^git\s(?:.*\s)?(?:reset|clean|push)\b/;
const DOWNLOAD_TO_SHELL =
    /(?<![^\s;|&(])(?:curl|wget)\s[^\n;&|]{0,4096}\|\s*(?:(?:sudo|env)\s+)?(?:sh|bash|zsh)(?:\s|$)/;
const NETWORK_WORD = /https?:\/\/|(?<![^\s;|&(])(?:curl|wget|ssh|scp|nc)\s/;

export function scanLong(
    command: string,
    rules: ReadonlyArray<readonly [RegExp, string]>,
): LongScan {
    const usesNetwork = NETWORK_WORD.test(command);
    if (DOWNLOAD_TO_SHELL.test(command)) {
        return {
            risk: 'high',
            reason: 'download piped into a shell',
            usesNetwork,
        };
    }
    let risky = 0;
    for (const [hit] of command.matchAll(STARTERS)) {
        const rule = rules.find(([pattern]) => pattern.test(hit));
        if (rule !== undefined) {
            return { risk: 'high', reason: rule[1], usesNetwork };
        }
        if (RISKY_WORD.test(hit)) {
            risky += 1;
        }
        if (risky > MAX_RISKY_HITS) {
            return {
                risk: 'high',
                reason: `more than ${String(MAX_RISKY_HITS)} risky words, not all analysed`,
                usesNetwork,
            };
        }
    }
    return {
        risk: 'medium',
        reason: `only the first ${String(MAX_HIT_LENGTH)} characters were analysed`,
        usesNetwork,
    };
}
