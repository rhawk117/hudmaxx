/**
 * Explains what a shell command or tool call touches, whether it reaches the
 * network and how risky it is. Heuristics only: nothing is executed.
 *
 * Every rule reads the words of one simple command, or one raw run of quoted
 * text, so a command of any length is rated by the same rules as a short one
 * at a cost linear in its length. Over MAX_COMMAND_LENGTH it is rated high.
 */
import {
    baseName,
    FILE_COMMANDS,
    firstIndex,
    type Parsed,
    SHELLS,
    SHORT_FLAGS,
    simpleCommands,
} from './explain_long';
import { TOOL } from './tool_names';

export type Risk = 'low' | 'medium' | 'high';

export interface CommandFacts {
    touches: string[];
    usesNetwork: boolean;
    risk: Risk;
    reason: string;
}

type WordTest = (word: string) => boolean;
type Rule = readonly [RegExp, string];
type Verdict = Pick<CommandFacts, 'reason' | 'risk'>;
type Rating = Verdict & { network: boolean };

type Step = readonly [needle: string, test: WordTest];

interface WordRule {
    starters: readonly string[];
    steps: readonly Step[];
    reason: string;
}

const MAX_TOUCHES = 6;
const MAX_COMMAND_LENGTH = 1_000_000;
const RISK_ORDER: readonly Risk[] = ['low', 'medium', 'high'];
const BLANKS = /\s+/;
const EXTENSION = /\.[A-Za-z0-9]{1,5}$/;
const URL = /https?:\/\//;
const OTHER_BLANKS = /[^\S ]/;
const RAW_BREAK = /[\n;|&'"`()]/g;
const INSTALL = /^(?:npm|bun|pnpm|yarn|pip|uv|cargo)\s+(?:install|i|add)\b/;
const NETWORK = new RegExp(
    `${INSTALL.source}|^(?:curl|wget|ssh|scp|nc|gh)(?:\\s|$)|^git\\s+(?:push|pull|fetch|clone)\\b|^docker\\s+(?:pull|push)\\b|^uv\\s+pip\\b|^rsync\\s(?:.*\\s)?[^\\s/-][^\\s/]*:`,
);

const DOWNLOADS: ReadonlySet<string> = new Set(['curl', 'wget']);
const SINKS = new Set('/dev/null /dev/stdout /dev/stderr /dev/tty'.split(' '));
const FILE_WRITERS = new Set('mv cp tee touch mkdir ln rm rmdir'.split(' '));
const INSTALLERS = 'npm bun pnpm yarn pip uv cargo'.split(' ');
const NETWORK_NAMES: ReadonlySet<string> = new Set(
    'curl wget ssh scp nc gh git docker rsync'.split(' ').concat(INSTALLERS),
);

function exactly(text: string): Step {
    return [text, (word) => word === text];
}

function shortFlagWith(word: string, letters: RegExp): boolean {
    return word.startsWith('-') && SHORT_FLAGS.test(word) && letters.test(word);
}

function flagFrom(word: string, pattern: RegExp): boolean {
    return word.startsWith('-') && pattern.test(word);
}

function blankWords(text: string): string[] {
    return OTHER_BLANKS.test(text) ? text.split(BLANKS) : text.split(' ');
}

function isDeleteFlag(word: string): boolean {
    const long = word === '--recursive' || word === '--force';
    return long || shortFlagWith(word, /[rRf]/);
}

function isCleanFlag(word: string): boolean {
    return flagFrom(word, /^-\w*f/) || word.startsWith('--force');
}

function isPushFlag(word: string): boolean {
    return word.startsWith('--force') || shortFlagWith(word, /f/);
}

function isHard(word: string): boolean {
    return word.includes('--hard');
}

function isRm(word: string): boolean {
    return baseName(word) === 'rm';
}

function isFindDelete(word: string): boolean {
    return flagFrom(word, /^-delete\b/);
}

function isTreeFlag(word: string): boolean {
    return flagFrom(word, /^-\w*R/) || word.startsWith('--recursive');
}

function rule(starters: string, reason: string, ...steps: Step[]): WordRule {
    return { starters: starters.split(' '), steps, reason };
}

const HIGH_RULES: readonly WordRule[] = [
    rule('sudo', 'runs as root'),
    rule('rm', 'recursive or forced delete', ['-', isDeleteFlag]),
    rule('git', 'git reset --hard', exactly('reset'), ['--hard', isHard]),
    rule('git', 'git clean -f', exactly('clean'), ['-', isCleanFlag]),
    rule('git', 'forced push', exactly('push'), ['-', isPushFlag]),
    rule('dd', 'raw disk write'),
    rule('shred', 'destroys file contents'),
    rule('find', 'find deletes files', ['-delete', isFindDelete]),
    rule('find', 'find deletes files', exactly('-exec'), ['rm', isRm]),
    rule('mkfs', 'formats a filesystem'),
    rule('chmod chown', 'recursive permission change', ['-', isTreeFlag]),
];

const STARTERS = [...new Set(HIGH_RULES.flatMap((entry) => entry.starters))];
// NOTE:: a raw run starts after a quote or separator and ends at the next one.
const RAW_STARTER = new RegExp(
    `(?<![^\\s/;|&'"\`()])(?:${STARTERS.join('|')})`,
    'g',
);

const SED_WRITE = /^sed\s(?:.*\s)?(?:-\w*i|--in-place)/;
const GIT_WRITE =
    /^git\s+(?:commit|checkout|switch|add|merge|rebase|restore|stash|cherry-pick)\b/;
const WRITE_RULES: ReadonlyMap<string, Rule> = new Map([
    ['sed', [SED_WRITE, 'edits a file in place']],
    ['git', [GIT_WRITE, 'changes the git repository']],
    ...INSTALLERS.map((name): [string, Rule] => [
        name,
        [INSTALL, 'installs packages'],
    ]),
]);

function starterKey(word: string): string {
    const name = baseName(word);
    return name.startsWith('mkfs') ? 'mkfs' : name;
}

function mayMatch(rule: WordRule, text: string): boolean {
    const started = rule.starters.some((starter) => text.includes(starter));
    return started && rule.steps.every(([needle]) => text.includes(needle));
}

function matchesRule(rule: WordRule, words: readonly string[]): boolean {
    let next = -1;
    for (const word of words) {
        if (next !== -1) {
            next += rule.steps[next]?.[1](word) === true ? 1 : 0;
        } else if (rule.starters.includes(starterKey(word))) {
            next = 0;
        }
    }
    return next === rule.steps.length;
}

function highRuleReason(words: readonly string[], text: string): string | null {
    const found = HIGH_RULES.find(
        (entry) => mayMatch(entry, text) && matchesRule(entry, words),
    );
    return found?.reason ?? null;
}

function rawHighReason(text: string): string | null {
    if (!STARTERS.some((starter) => text.includes(starter))) {
        return null;
    }
    RAW_STARTER.lastIndex = 0;
    for (let found = RAW_STARTER.exec(text); found !== null;) {
        RAW_BREAK.lastIndex = found.index;
        const end = RAW_BREAK.exec(text)?.index ?? text.length;
        const run = text.slice(found.index, end);
        const reason = highRuleReason(blankWords(run), run);
        if (reason !== null) {
            return reason;
        }
        RAW_STARTER.lastIndex = end;
        found = RAW_STARTER.exec(text);
    }
    return null;
}

function highReason(parsed: Parsed, previous: Parsed | null): string | null {
    const fromDownload = previous !== null && DOWNLOADS.has(previous.name);
    if (parsed.piped && fromDownload && SHELLS.has(parsed.name)) {
        return 'download piped into a shell';
    }
    const deviceArg =
        parsed.text.includes('of=/dev/') &&
        parsed.words.some((word) => word.startsWith('of=/dev/'));
    const device = parsed.targets.some(
        (target) => target.startsWith('/dev/') && !SINKS.has(target),
    );
    if (deviceArg || device) {
        return 'writes to a device';
    }
    return highRuleReason(parsed.words, parsed.text);
}

function mediumReason(parsed: Parsed): string | null {
    if (parsed.targets.some((target) => !SINKS.has(target))) {
        return 'redirects output to a file';
    }
    if (FILE_WRITERS.has(parsed.name)) {
        return 'writes files';
    }
    const rule = WRITE_RULES.get(parsed.name);
    return rule?.[0].test(parsed.line) === true ? rule[1] : null;
}

function usesNetworkIn({ line, name }: Parsed): boolean {
    const named = NETWORK_NAMES.has(name) && NETWORK.test(line);
    return named || (line.includes('://') && URL.test(line));
}

function riskOf(parsed: Parsed, previous: Parsed | null): Rating {
    const network = usesNetworkIn(parsed);
    const high = highReason(parsed, previous);
    if (high !== null) {
        return { risk: 'high', reason: high, network };
    }
    if (network) {
        return { risk: 'medium', reason: 'uses the network', network };
    }
    const medium = mediumReason(parsed);
    if (medium !== null) {
        return { risk: 'medium', reason: medium, network };
    }
    return { risk: 'low', reason: 'read-only', network };
}

function raiseRisk(facts: CommandFacts, verdict: Verdict): void {
    if (RISK_ORDER.indexOf(verdict.risk) > RISK_ORDER.indexOf(facts.risk)) {
        facts.risk = verdict.risk;
        facts.reason = verdict.reason;
    }
}

function looksLikePath(word: string): boolean {
    if (word.startsWith('-')) {
        return false;
    }
    if (word.includes('/')) {
        return !URL.test(word);
    }
    return word.startsWith('~') || (word.includes('.') && EXTENSION.test(word));
}

function operands({ args, name, text }: Parsed): string[] {
    if (name === 'find') {
        const lead = firstIndex(args, 0, (a) => !/^-[HLP]$/.test(a));
        const starts = args.slice(lead);
        const end = firstIndex(starts, 0, (a) => /^[-(!]/.test(a));
        return starts.slice(0, end);
    }
    if (!FILE_COMMANDS.has(name)) {
        const paths = /[/~.]/.test(text);
        return paths ? args.filter((arg) => looksLikePath(arg)) : [];
    }
    const flags = text.includes('-');
    const files = flags ? args.filter((a) => !a.startsWith('-')) : args;
    return /^ch(?:mod|own)$/.test(name) ? files.slice(1) : files;
}

function addTouches(touches: Set<string>, parsed: Parsed): void {
    if (touches.size >= MAX_TOUCHES) {
        return;
    }
    for (const path of operands(parsed).concat(parsed.targets)) {
        if (touches.size < MAX_TOUCHES) {
            touches.add(path);
        }
    }
}

export function explainCommand(command: string): CommandFacts {
    if (command.length > MAX_COMMAND_LENGTH) {
        return {
            touches: [],
            usesNetwork: false,
            risk: 'high',
            reason: `longer than ${String(MAX_COMMAND_LENGTH)} characters, too long to analyse`,
        };
    }
    const { commands, quoted } = simpleCommands(command);
    const touches = new Set<string>();
    const facts: CommandFacts = {
        touches: [],
        usesNetwork: false,
        risk: 'low',
        reason: 'read-only',
    };
    commands.forEach((parsed, index) => {
        const rating = riskOf(parsed, commands[index - 1] ?? null);
        facts.usesNetwork = facts.usesNetwork || rating.network;
        raiseRisk(facts, rating);
        addTouches(touches, parsed);
    });
    const raw = facts.risk === 'high' ? null : rawHighReason(quoted.join('\n'));
    if (raw !== null) {
        raiseRisk(facts, { risk: 'high', reason: raw });
    }
    facts.touches = [...touches];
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
    if (tool === TOOL.bash) {
        return explainCommand(stringField(input, 'command') ?? '');
    }
    if (tool === TOOL.edit || tool === TOOL.write) {
        return editFacts(stringField(input, 'file_path'));
    }
    if (tool === TOOL.notebookEdit) {
        return editFacts(stringField(input, 'notebook_path'));
    }
    const web = tool === TOOL.webFetch || tool === TOOL.webSearch;
    return {
        touches: [],
        usesNetwork: web,
        risk: 'low',
        reason: web ? 'reads from the web' : 'no known side effects',
    };
}
