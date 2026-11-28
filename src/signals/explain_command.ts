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
    name: string;
    piped: boolean;
}

type Rule = readonly [RegExp, string];
type Verdict = Pick<CommandFacts, 'reason' | 'risk'>;

const MAX_TOUCHES = 6;
const MAX_RAW_SCAN = 4096;
const MAX_TAIL_HITS = 64;
const RISK_ORDER: readonly Risk[] = ['low', 'medium', 'high'];

// One match per separator or word; quotes and escapes stay inside the word.
const TOKEN =
    /[ \t]*(?:(&&|\|\||;|\||\n)|((?:[^\s'"&;|]|\\.|'[^']*'|"(?:[^"\\]|\\.)*"|&(?!&))+))/g;
const QUOTED = /'([^']*)'|"((?:[^"\\]|\\.)*)"|\\(.)/g;
const SPACED_REDIRECT = /(\d*>>?)[ \t]+(?=[^\s&])/g;
const REDIRECT = /^(?:\d*|&)>>?(.*)$/;
const DURATION = /^\d+(?:\.\d+)?[smhd]?$/;
const URL = /https?:\/\//;
const ASSIGNMENT = /^\w+=/;
const EXTENSION = /\.[A-Za-z0-9]{1,5}$/;
const SHELL = /^(?:sh|bash|zsh)(?:\s|$)/;
const SHELL_FLAG = /^-\w*c\w*$/;
// NOTE:: raw suffix from each word start to the next quote or separator.
const RAW_SUFFIX = /(?<![^\s/;|&'"`()])(?=([^\s;|&'"`()][^\n;|&'"`()]*))/g;
const DOWNLOAD = /^(?:curl|wget)(?:\s|$)/;
const DEVICE_ARG = /(?:^|\s)of=\/dev\//;
const INSTALL = /^(?:npm|bun|pnpm|yarn|pip|uv|cargo)\s+(?:install|i|add)\b/;

const NETWORK =
    /^(?:curl|wget|ssh|scp|nc|gh)(?:\s|$)|^git\s+(?:push|pull|fetch|clone)\b|^docker\s+(?:pull|push)\b|^uv\s+pip\b|^rsync\s(?:.*\s)?[^\s/-][^\s/]*:/;

const PREFIXES: ReadonlySet<string> = new Set(
    'sudo env nohup time command exec'.split(' '),
);

const WRAPPERS: ReadonlySet<string> = new Set(['xargs', 'timeout', 'nice']);
const SINKS: ReadonlySet<string> = new Set(
    '/dev/null /dev/stdout /dev/stderr /dev/tty'.split(' '),
);
const FILE_COMMANDS: ReadonlySet<string> = new Set(
    'rm mv cp ls cat mkdir rmdir touch chmod chown ln tee shred'.split(' '),
);
const OTHER_KNOWN =
    /^(?:git|dd|find|sed|curl|wget|ssh|scp|nc|gh|docker|rsync|sh|bash|zsh|npm|bun|pnpm|yarn|pip|uv|cargo|mkfs\S*)$/;

const HIGH_RULES: readonly Rule[] = [
    [/^sudo(?:\s|$)/, 'runs as root'],
    [
        /^rm\s(?:.*\s)?(?:-\w*[rRf]\w*|--recursive|--force)(?:\s|$)/,
        'recursive or forced delete',
    ],
    [/^git\s(?:.*\s)?reset\s.*--hard/, 'git reset --hard'],
    [/^git\s(?:.*\s)?clean\s(?:.*\s)?(?:-\w*f|--force)/, 'git clean -f'],
    [
        /^git\s(?:.*\s)?push\s(?:.*\s)?(?:-\w*f\w*|--force\S*)(?:\s|$)/,
        'forced push',
    ],
    [/^dd(?:\s|$)/, 'raw disk write'],
    [/^shred(?:\s|$)/, 'destroys file contents'],
    [/^find\s(?:.*\s)?(?:-delete|-exec\s+rm)\b/, 'find deletes files'],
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

function unwrap(words: readonly string[]): string[] {
    let core = stripPrefix(words);
    while (WRAPPERS.has(core[0] ?? '')) {
        const rest = core.slice(1);
        const known = rest.findIndex((word) => {
            const name = baseName(word);
            return FILE_COMMANDS.has(name) || OTHER_KNOWN.test(name);
        });
        const start =
            known === -1
                ? rest.findIndex(
                      (word) => !word.startsWith('-') && !DURATION.test(word),
                  )
                : known;
        core = start === -1 ? [] : stripPrefix(rest.slice(start));
    }
    return core;
}

function parse(segment: Segment): Parsed {
    const plain = segment.words.filter((word) => !REDIRECT.test(word));
    const core = unwrap(plain);
    const [first = '', ...args] = core;
    return {
        name: baseName(first),
        line: [baseName(first), ...args].join(' '),
        args,
        targets: segment.words
            .filter((word) => REDIRECT.test(word))
            .map((word) => REDIRECT.exec(word)?.[1] ?? '')
            .filter((target) => target !== '' && !target.startsWith('&')),
        piped: segment.piped,
    };
}

function expandShell(segment: Segment): Segment[] {
    const plain = segment.words.filter((word) => !REDIRECT.test(word));
    const core = unwrap(plain);
    const script = SHELL_FLAG.test(core[1] ?? '') ? core[2] : undefined;
    if (!SHELL.test(baseName(core[0] ?? '')) || script === undefined) {
        return [segment];
    }
    return splitCommand(script)
        .flatMap((inner) => expandShell(inner))
        .map((inner, index) => ({
            words: inner.words,
            piped: index === 0 ? segment.piped : inner.piped,
        }));
}

function firstMatch(rules: readonly Rule[], ...lines: string[]): string | null {
    const rule = rules.find(([pattern]) =>
        lines.some((line) => pattern.test(line)),
    );
    return rule?.[1] ?? null;
}

// NOTE:: beyond MAX_RAW_SCAN only these high-risk starters are inspected.
const TAIL_HITS =
    /(?<![^\s;|&(])(?:sudo|rm|dd|shred|mkfs\S*|git|find|chmod|chown)\s[^\n;|&]{0,4096}/g;

function rawSuffixes(command: string): string[] {
    const tail = command.slice(MAX_RAW_SCAN).match(TAIL_HITS) ?? [];
    const head = command.slice(0, MAX_RAW_SCAN).matchAll(RAW_SUFFIX);
    return [...head]
        .map((m) => m[1] ?? '')
        .concat(tail.slice(0, MAX_TAIL_HITS));
}

function rawVerdict(command: string): Verdict {
    const reason = firstMatch(HIGH_RULES, ...rawSuffixes(command));
    if (reason === null) {
        return { risk: 'low', reason: 'read-only' };
    }
    return { risk: 'high', reason };
}

function isDevice(target: string): boolean {
    return target.startsWith('/dev/') && !SINKS.has(target);
}

function highReason(parsed: Parsed, previous: Parsed | null): string | null {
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
    if (parsed.targets.some((target) => !SINKS.has(target))) {
        return 'redirects output to a file';
    }
    return firstMatch(WRITE_RULES, parsed.line);
}

function usesNetworkIn({ line }: Parsed): boolean {
    return NETWORK.test(line) || INSTALL.test(line) || URL.test(line);
}

function looksLikePath(word: string): boolean {
    if (word.startsWith('-') || URL.test(word)) {
        return false;
    }
    const prefixed = /^(?:\.{1,2}\/|~)/.test(word);
    return prefixed || word.includes('/') || EXTENSION.test(word);
}

function operands(parsed: Parsed): string[] {
    if (parsed.name === 'find') {
        const lead = parsed.args.findIndex((arg) => !/^-[HLP]$/.test(arg));
        const args = lead === -1 ? [] : parsed.args.slice(lead);
        const end = args.findIndex((arg) => /^[-(!]/.test(arg));
        return end === -1 ? args : args.slice(0, end);
    }
    if (!FILE_COMMANDS.has(parsed.name)) {
        return parsed.args.filter((arg) => looksLikePath(arg));
    }
    const files = parsed.args.filter((arg) => !arg.startsWith('-'));
    return /^ch(?:mod|own)$/.test(parsed.name) ? files.slice(1) : files;
}

function riskOf(parsed: Parsed, previous: Parsed | null): Verdict {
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

function raiseRisk(facts: CommandFacts, verdict: Verdict): void {
    if (RISK_ORDER.indexOf(verdict.risk) > RISK_ORDER.indexOf(facts.risk)) {
        facts.risk = verdict.risk;
        facts.reason = verdict.reason;
    }
}

export function explainCommand(command: string): CommandFacts {
    const parsedList = splitCommand(command.slice(0, MAX_RAW_SCAN))
        .flatMap((segment) => expandShell(segment))
        .map((segment) => parse(segment));
    const touches = new Set<string>();
    const facts: CommandFacts = {
        touches: [],
        usesNetwork: false,
        ...rawVerdict(command),
    };
    parsedList.forEach((parsed, index) => {
        const verdict = riskOf(parsed, parsedList[index - 1] ?? null);
        facts.usesNetwork = facts.usesNetwork || usesNetworkIn(parsed);
        raiseRisk(facts, verdict);
        for (const path of [...operands(parsed), ...parsed.targets]) {
            touches.add(path);
        }
    });
    facts.touches = [...touches].slice(0, MAX_TOUCHES);
    return facts;
}

function stringField(input: unknown, key: string): string | null {
    const value: unknown = Reflect.get(Object(input), key);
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
    const web = tool === 'WebFetch' || tool === 'WebSearch';
    return {
        touches: [],
        usesNetwork: web,
        risk: 'low',
        reason: web ? 'reads from the web' : 'no known side effects',
    };
}
