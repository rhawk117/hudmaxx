/**
 * Explains what a shell command or tool call touches, whether it reaches the
 * network and how risky it is. Heuristics only: nothing is executed.
 */
export type Risk = 'low' | 'medium' | 'high';

export interface CommandFacts {
    touches: string[];
    usesNetwork: boolean;
    risk: Risk;
    reason: string;
}

interface Segment {
    words: string[];
    piped: boolean;
}

interface Parsed {
    line: string;
    args: string[];
    targets: string[];
    sudo: boolean;
    piped: boolean;
}

type Rule = readonly [RegExp, string];

const MAX_TOUCHES = 6;
const RISK_ORDER: readonly Risk[] = ['low', 'medium', 'high'];

// One match per separator or word; quotes and escapes stay inside the word.
const TOKEN =
    /[ \t]*(?:(&&|\|\||;|\||\n)|((?:[^\s'"&;|]|\\.|'[^']*'|"(?:[^"\\]|\\.)*"|&(?!&))+))/g;
const QUOTED = /'([^']*)'|"((?:[^"\\]|\\.)*)"|\\(.)/g;
const SPACED_REDIRECT = /(\d*>>?)[ \t]+(?=[^\s&])/g;
const REDIRECT = /^(?:\d*|&)>>?(.*)$/;
const URL = /https?:\/\//;
const ASSIGNMENT = /^\w+=/;
const EXTENSION = /\.[A-Za-z0-9]{1,5}$/;
const SHELL = /^(?:sh|bash|zsh)(?:\s|$)/;
const DOWNLOAD = /^(?:curl|wget)(?:\s|$)/;
const DEVICE_ARG = /(?:^|\s)of=\/dev\//;
const INSTALL = /^(?:npm|bun|pnpm|yarn|pip|uv|cargo)\s+(?:install|i|add)\b/;

const NETWORK =
    /^(?:curl|wget|ssh|scp|nc|gh)(?:\s|$)|^git\s+(?:push|pull|fetch|clone)\b|^docker\s+(?:pull|push)\b|^uv\s+pip\b|^rsync\s(?:.*\s)?[^\s/-][^\s/]*:/;

const PREFIXES: ReadonlySet<string> = new Set([
    'sudo',
    'env',
    'nohup',
    'time',
    'command',
]);

const HIGH_RULES: readonly Rule[] = [
    [
        /^rm\s(?:.*\s)?(?:-\w*[rRf]\w*|--recursive|--force)(?:\s|$)/,
        'recursive or forced delete',
    ],
    [/^git\s+reset\s.*--hard/, 'git reset --hard'],
    [/^git\s+clean\s(?:.*\s)?(?:-\w*f|--force)/, 'git clean -f'],
    [/^git\s+push\s(?:.*\s)?(?:-\w*f\w*|--force\S*)(?:\s|$)/, 'forced push'],
    [/^dd(?:\s|$)/, 'raw disk write'],
    [/^mkfs/, 'formats a filesystem'],
    [
        /^(?:chmod|chown)\s(?:.*\s)?(?:-\w*R|--recursive)/,
        'recursive permission change',
    ],
];

const WRITE_RULES: readonly Rule[] = [
    [/^(?:mv|cp|tee|touch|mkdir|ln|rm|rmdir)(?:\s|$)/, 'writes files'],
    [/^sed\s(?:.*\s)?(?:-\w*i|--in-place)/, 'edits a file in place'],
    [
        /^git\s+(?:commit|checkout|switch|add|merge|rebase|restore|stash|cherry-pick)\b/,
        'changes the git repository',
    ],
    [INSTALL, 'installs packages'],
];

function unquote(word: string): string {
    return word.replace(
        QUOTED,
        (...groups: Array<string | undefined>) =>
            groups[1] ?? groups[2] ?? groups[3] ?? '',
    );
}

function splitCommand(command: string): Segment[] {
    const segments: Segment[] = [];
    let words: string[] = [];
    let piped = false;
    for (const match of command
        .replace(SPACED_REDIRECT, '$1')
        .matchAll(TOKEN)) {
        const separator = match[1];
        if (separator === undefined) {
            words.push(unquote(match[2] ?? ''));
            continue;
        }
        segments.push({ words, piped });
        words = [];
        piped = separator === '|';
    }
    segments.push({ words, piped });
    return segments.filter((segment) => segment.words.length > 0);
}

function baseName(word: string): string {
    return word.slice(word.lastIndexOf('/') + 1);
}

function stripPrefix(words: readonly string[]): string[] {
    const start = words.findIndex(
        (word) => !PREFIXES.has(word) && !ASSIGNMENT.test(word),
    );
    return start === -1 ? [] : words.slice(start);
}

function redirectTarget(word: string): string {
    return REDIRECT.exec(word)?.[1] ?? '';
}

function parse(segment: Segment): Parsed {
    const plain = segment.words.filter((word) => !REDIRECT.test(word));
    const core = stripPrefix(plain);
    const [first = '', ...args] = core;
    return {
        line: [baseName(first), ...args].join(' '),
        args,
        targets: segment.words
            .filter((word) => REDIRECT.test(word))
            .map((word) => redirectTarget(word))
            .filter((target) => target !== '' && !target.startsWith('&')),
        sudo: plain.slice(0, plain.length - core.length).includes('sudo'),
        piped: segment.piped,
    };
}

function firstMatch(rules: readonly Rule[], line: string): string | null {
    const rule = rules.find(([pattern]) => pattern.test(line));
    return rule === undefined ? null : rule[1];
}

function isDevice(target: string): boolean {
    return target.startsWith('/dev/') && target !== '/dev/null';
}

function highReason(parsed: Parsed, previous: Parsed | null): string | null {
    if (parsed.sudo) {
        return 'runs as root';
    }
    const fromDownload = previous !== null && DOWNLOAD.test(previous.line);
    if (parsed.piped && fromDownload && SHELL.test(parsed.line)) {
        return 'download piped into a shell';
    }
    if (parsed.targets.some(isDevice) || DEVICE_ARG.test(parsed.line)) {
        return 'writes to a device';
    }
    return firstMatch(HIGH_RULES, parsed.line);
}

function mediumReason(parsed: Parsed): string | null {
    if (parsed.targets.some((target) => target !== '/dev/null')) {
        return 'redirects output to a file';
    }
    return firstMatch(WRITE_RULES, parsed.line);
}

function usesNetworkIn(parsed: Parsed): boolean {
    const text = parsed.line;
    return NETWORK.test(text) || INSTALL.test(text) || URL.test(text);
}

function looksLikePath(word: string): boolean {
    if (word.startsWith('-') || URL.test(word)) {
        return false;
    }
    const prefixed = /^(?:\.{1,2}\/|~)/.test(word);
    return prefixed || word.includes('/') || EXTENSION.test(word);
}

function riskOf(
    parsed: Parsed,
    previous: Parsed | null,
): Pick<CommandFacts, 'reason' | 'risk'> {
    const high = highReason(parsed, previous);
    if (high !== null) {
        return { risk: 'high', reason: high };
    }
    if (usesNetworkIn(parsed)) {
        return { risk: 'medium', reason: 'uses the network' };
    }
    const medium = mediumReason(parsed);
    if (medium !== null) {
        return { risk: 'medium', reason: medium };
    }
    return { risk: 'low', reason: 'read-only' };
}

function raiseRisk(
    facts: CommandFacts,
    verdict: Pick<CommandFacts, 'reason' | 'risk'>,
): void {
    if (RISK_ORDER.indexOf(verdict.risk) > RISK_ORDER.indexOf(facts.risk)) {
        facts.risk = verdict.risk;
        facts.reason = verdict.reason;
    }
}

export function explainCommand(command: string): CommandFacts {
    const parsedList = splitCommand(command).map((segment) => parse(segment));
    const touches = new Set<string>();
    const facts: CommandFacts = {
        touches: [],
        usesNetwork: false,
        risk: 'low',
        reason: 'read-only',
    };
    parsedList.forEach((parsed, index) => {
        const verdict = riskOf(parsed, parsedList[index - 1] ?? null);
        facts.usesNetwork = facts.usesNetwork || usesNetworkIn(parsed);
        raiseRisk(facts, verdict);
        for (const path of [...parsed.args, ...parsed.targets]) {
            if (looksLikePath(path)) {
                touches.add(path);
            }
        }
    });
    facts.touches = [...touches].slice(0, MAX_TOUCHES);
    return facts;
}

function stringField(input: unknown, key: string): string | null {
    if (typeof input !== 'object' || input === null) {
        return null;
    }
    const value: unknown = Reflect.get(input, key);
    return typeof value === 'string' ? value : null;
}

function editFacts(path: string | null): CommandFacts {
    return {
        touches: path === null ? [] : [path],
        usesNetwork: false,
        risk: 'medium',
        reason: 'edits a file',
    };
}

export function explainTool(tool: string, input: unknown): CommandFacts {
    if (tool === 'Bash') {
        return explainCommand(stringField(input, 'command') ?? '');
    }
    if (tool === 'Edit' || tool === 'Write') {
        return editFacts(stringField(input, 'file_path'));
    }
    if (tool === 'NotebookEdit') {
        return editFacts(stringField(input, 'notebook_path'));
    }
    if (tool === 'WebFetch' || tool === 'WebSearch') {
        return {
            touches: [],
            usesNetwork: true,
            risk: 'low',
            reason: 'reads from the web',
        };
    }
    return {
        touches: [],
        usesNetwork: false,
        risk: 'low',
        reason: 'no known side effects',
    };
}
