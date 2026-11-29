/**
 * The engine's tool names, declared once so every module that branches on a
 * tool compares against the same string.
 */
export const TOOL = {
    agent: 'Agent',
    ask: 'AskUserQuestion',
    bash: 'Bash',
    edit: 'Edit',
    glob: 'Glob',
    grep: 'Grep',
    notebookEdit: 'NotebookEdit',
    read: 'Read',
    skill: 'Skill',
    webFetch: 'WebFetch',
    webSearch: 'WebSearch',
    write: 'Write',
} as const;
