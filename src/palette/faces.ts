/**
 * Agent faces: the shape follows the model, the mood and hue follow how much
 * of that agent's context is used. One icon per face, one cell wide. The
 * agent's type picks the colour of its bar and name.
 */
import type { GlyphSet } from './glyphs';
import type { HueName } from './hues';
import type { ColorRole } from './themes';

export interface Face {
    icon: string;
    hue: HueName;
}

interface Step {
    below: number;
    hue: HueName;
}

const STEPS: readonly Step[] = [
    { below: 50, hue: 'blue' },
    { below: 70, hue: 'green' },
    { below: 85, hue: 'amber' },
    { below: 95, hue: 'red' },
];

const DEAD_HUE: HueName = 'pink';
const SAD_FROM = 85;
const HAPPY = '\u263A';
const SAD = '\u2639';

const HAIKU: readonly string[] = [
    '\u{F171A}',
    '\u{F167A}',
    '\u{F16A0}',
    '\u{F169E}',
    '\u{F16A2}',
];

const SONNET: readonly string[] = [
    '\u{F1719}',
    '\u{F06A9}',
    '\u{F169F}',
    '\u{F169D}',
    '\u{F16A1}',
];

const OPUS: readonly string[] = [
    '\u{F0C71}',
    '\u{F0C68}',
    '\u{F0C74}',
    '\u{F0C69}',
    '\u{F0C6E}',
];

const OTHER: readonly string[] = [
    '\u{F01F5}',
    '\u{F01F2}',
    '\u{F01F6}',
    '\u{F0C6A}',
    '\u{F069B}',
];

function shapeFor(model: string): readonly string[] {
    const id = model.toLowerCase();
    if (id.includes('haiku')) {
        return HAIKU;
    }
    if (id.includes('sonnet')) {
        return SONNET;
    }
    if (id.includes('opus')) {
        return OPUS;
    }
    return OTHER;
}

function isKnown(percent: number | null): percent is number {
    return percent !== null && !Number.isNaN(percent);
}

function stepIndex(percent: number | null): number {
    if (!isKnown(percent)) {
        return 0;
    }
    const index = STEPS.findIndex((step) => percent < step.below);
    return index === -1 ? STEPS.length : index;
}

export function faceFor(
    model: string,
    percent: number | null,
    set: GlyphSet,
): Face {
    const index = stepIndex(percent);
    const hue = STEPS[index]?.hue ?? DEAD_HUE;
    if (set === 'unicode') {
        const sad = isKnown(percent) && percent >= SAD_FROM;
        return { icon: sad ? SAD : HAPPY, hue };
    }
    return { icon: shapeFor(model)[index] ?? '', hue };
}

/** The colour role of an agent's bar and name, from its type. */
export function agentTypeRole(type: string): ColorRole {
    switch (type.toLowerCase()) {
        case 'general-purpose':
        case 'general':
            return 'agentGeneral';
        case 'explore':
            return 'agentExplore';
        case 'plan':
            return 'agentPlan';
        default:
            return 'agentOther';
    }
}

/** What an agent is drawn from wherever it appears. */
export interface AgentSource {
    model: string;
    type: string;
    /** The agent's own name; empty falls back to its type. */
    name: string;
    contextPercent: number | null;
}

/** The face, the bar colour and the name split at its plugin prefix. */
export interface AgentIdentity {
    face: Face;
    barRole: ColorRole;
    prefix: string;
    base: string;
}

const PLUGIN_SEPARATOR = ':';

/**
 * One agent's identity, shared by every surface that draws an agent, so the
 * face, bar colour and name split cannot disagree between them.
 */
export function agentIdentity(
    agent: AgentSource,
    glyphs: GlyphSet,
): AgentIdentity {
    const name = agent.name === '' ? agent.type : agent.name;
    const cut = name.lastIndexOf(PLUGIN_SEPARATOR) + 1;
    return {
        face: faceFor(agent.model, agent.contextPercent, glyphs),
        barRole: agentTypeRole(agent.type),
        prefix: name.slice(0, cut),
        base: name.slice(cut),
    };
}
