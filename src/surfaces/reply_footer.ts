/**
 * Reply card footer: "● state" then one group of token and cost figures,
 * joined by " · ". Facts drop by priority: tok/s, wrote, in, hit. Pure; the
 * fast mode flag arrives with the view and the price from the cost module.
 * ReplyStats carries no streaming flag, so the state reads "done".
 */
import type { ReplyStats } from '../adapter/state';
import { MARKS, statusGlyph } from '../palette/glyphs';
import type { GlyphSet } from '../palette/glyphs';
import { formatMoney, formatPercent, formatTokens } from '../render/format';
import { labelledRow } from '../render/groups';
import type { Group } from '../render/groups';
import type { Cell } from '../render/layout';
import { apiCost } from '../signals/cost';

const MS_PER_SECOND = 1000;
const PERCENT = 100;

const PRIORITY = {
    output: 9,
    cost: 8,
    cacheRead: 5,
    hitRate: 4,
    input: 3,
    cacheWrite: 2,
    speed: 1,
} as const;

function cell(text: string, priority: number): Cell {
    return { text, priority, role: 'dim' };
}

function speedCell(stats: ReplyStats): Cell | null {
    if (stats.apiMs <= 0) {
        return null;
    }
    const perSecond = (stats.usage.output * MS_PER_SECOND) / stats.apiMs;
    return cell(`${formatTokens(perSecond)} tok/s`, PRIORITY.speed);
}

function hitRateCell(stats: ReplyStats): Cell | null {
    const { input, cacheRead, cacheWrite5m, cacheWrite1h } = stats.usage;
    const total = cacheRead + input + cacheWrite5m + cacheWrite1h;
    if (total <= 0) {
        return null;
    }
    const percent = (cacheRead / total) * PERCENT;
    return cell(`hit ${formatPercent(percent)}`, PRIORITY.hitRate);
}

function cacheWriteCell(stats: ReplyStats): Cell | null {
    const parts: string[] = [];
    if (stats.usage.cacheWrite5m > 0) {
        parts.push(`${formatTokens(stats.usage.cacheWrite5m)}@5m`);
    }
    if (stats.usage.cacheWrite1h > 0) {
        parts.push(`${formatTokens(stats.usage.cacheWrite1h)}@1h`);
    }
    if (parts.length === 0) {
        return null;
    }
    return cell(`wrote ${parts.join(' ')}`, PRIORITY.cacheWrite);
}

function costCell(
    stats: ReplyStats,
    // eslint-disable-next-line no-restricted-syntax -- FBT001: signature fixed by the cost interface
    isFastMode: boolean,
): Cell | null {
    const cost = apiCost(stats.usage, stats.model, isFastMode);
    if (cost === null) {
        return null;
    }
    const text = `${MARKS.approx}${formatMoney(cost)} API-eq`;
    return cell(text, PRIORITY.cost);
}

export interface FooterLayout {
    columns: number;
    glyphs: GlyphSet;
}

export function replyFooterCells(
    stats: ReplyStats,
    // eslint-disable-next-line no-restricted-syntax -- FBT001: signature fixed by the cost interface
    isFastMode: boolean,
    layout: FooterLayout,
): Cell[] {
    const { usage } = stats;
    const { columns, glyphs } = layout;
    const cells = [
        cell(`out ${formatTokens(usage.output)}`, PRIORITY.output),
        speedCell(stats),
        cell(`in ${formatTokens(usage.input)}`, PRIORITY.input),
        cell(`cache read ${formatTokens(usage.cacheRead)}`, PRIORITY.cacheRead),
        hitRateCell(stats),
        cacheWriteCell(stats),
        costCell(stats, isFastMode),
    ].filter((entry): entry is Cell => entry !== null);
    const groups: Group[] = [{ cells, priority: 1 }];
    return labelledRow(
        `${statusGlyph('running', glyphs)} done`,
        groups,
        columns,
    );
}
