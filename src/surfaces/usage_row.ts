/**
 * Usage row: the context gauge, then the 5-hour and 7-day limits, on a row of
 * their own above the band. Each group is a label, a thin tape and the
 * figures; groups are split by a dim divider. When the row is too wide the
 * tapes shorten first, then the 7-day group drops, then the 5-hour group; the
 * context gauge always stays. A figure with no value yet is a dim dash. Pure:
 * everything arrives in the view.
 */
import type { MeasureState } from '../adapter/state';
import type { Ui } from '../adapter/ui';
import { MARKS, TAPE_GLYPHS } from '../palette/glyphs';
import type { ColorRole, Theme } from '../palette/themes';
import { formatPercent, formatResetTime, formatTokens } from '../render/format';
import { zoneRole } from '../render/gauge';
import type { Cell } from '../render/layout';
import { displayWidth } from '../render/width';
import type { HudConfig } from '../signals/config';
import { COMPACT_AT_PERCENT } from '../signals/context';

export interface UsageView {
    measure: MeasureState;
    config: HudConfig;
}

const DIVIDER = '  ▏  ';
const DASH = '—';
const PERCENT = 100;
const PRIORITY = 1;

interface TapeSizes {
    context: number;
    limit: number;
}

const SIZES: readonly TapeSizes[] = [
    { context: 16, limit: 10 },
    { context: 12, limit: 8 },
    { context: 8, limit: 6 },
    { context: 6, limit: 4 },
    { context: 4, limit: 3 },
];

const FIVE_HOUR = { kind: 'five_hour', label: '5h' } as const;
const SEVEN_DAY = { kind: 'seven_day', label: '7d' } as const;

function cell(text: string, role: ColorRole): Cell {
    return { text, priority: PRIORITY, role };
}

function run(count: number, glyph: string, role: ColorRole): Cell[] {
    if (count <= 0) {
        return [];
    }
    return [cell(glyph.repeat(count), role)];
}

function clampPercent(percent: number): number {
    if (!Number.isFinite(percent)) {
        return 0;
    }
    return Math.min(PERCENT, Math.max(0, percent));
}

function markerIndex(markerPercent: number | null, width: number): number {
    if (markerPercent === null) {
        return -1;
    }
    const at = Math.ceil((clampPercent(markerPercent) * width) / PERCENT) - 1;
    return Math.min(width - 1, Math.max(0, at));
}

type FillRole = (index: number, width: number) => ColorRole;

function solid(role: ColorRole): FillRole {
    return () => role;
}

interface Tape {
    percent: number | null;
    width: number;
    markerPercent: number | null;
    fill: FillRole;
}

/** Filled cells, one run per stretch of equal colour. */
function filledRuns(count: number, width: number, fill: FillRole): Cell[] {
    const cells: Cell[] = [];
    for (let index = 0; index < count; index += 1) {
        const role = fill(index, width);
        const last = cells.at(-1);
        if (last?.role === role) {
            last.text += TAPE_GLYPHS.filled;
        } else {
            cells.push(cell(TAPE_GLYPHS.filled, role));
        }
    }
    return cells;
}

function tapeCells(tape: Tape): Cell[] {
    const { width, fill } = tape;
    if (width <= 0) {
        return [];
    }
    const percent = tape.percent === null ? 0 : clampPercent(tape.percent);
    const filled = Math.floor((percent * width) / PERCENT);
    const marker = markerIndex(tape.markerPercent, width);
    const head = filledRuns(filled, width, fill);
    if (marker < filled) {
        return [...head, ...run(width - filled, TAPE_GLYPHS.empty, 'dim')];
    }
    return [
        ...head,
        ...run(marker - filled, TAPE_GLYPHS.empty, 'dim'),
        cell(TAPE_GLYPHS.marker, 'warn'),
        ...run(width - marker - 1, TAPE_GLYPHS.empty, 'dim'),
    ];
}

function percentRole(view: UsageView, percent: number): ColorRole {
    const limits = view.config.thresholds;
    if (percent < limits.contextGradeB) {
        return 'ok';
    }
    if (percent < limits.contextGradeC) {
        return 'info';
    }
    if (percent < limits.contextGradeD) {
        return 'note';
    }
    if (percent < limits.contextGradeF) {
        return 'warn';
    }
    return 'bad';
}

/**
 * Where the auto-compact threshold sits, in percent of the window. Null means
 * auto-compaction is off; the fallback stands in until the threshold is read.
 */
function compactPercent(measure: MeasureState): number | null {
    const compact = measure.autoCompact;
    if (compact === null) {
        return COMPACT_AT_PERCENT;
    }
    if (!compact.isEnabled) {
        return null;
    }
    const window = measure.contextWindow;
    const threshold = compact.thresholdTokens;
    if (threshold === null || window === null || window <= 0) {
        return COMPACT_AT_PERCENT;
    }
    return (threshold / window) * PERCENT;
}

function contextGroup(view: UsageView, width: number): Cell[] {
    const { measure } = view;
    const percent = measure.contextPercent;
    const fillRole = percent === null ? 'dim' : percentRole(view, percent);
    const tape = tapeCells({
        percent,
        width,
        markerPercent: compactPercent(measure),
        fill: percent === null ? solid('dim') : zoneRole,
    });
    const cells = [cell('ctx ', 'dim'), ...tape, cell(' ', 'dim')];
    if (percent === null) {
        return [...cells, cell(DASH, 'dim')];
    }
    cells.push({ ...cell(formatPercent(percent), fillRole), bold: true });
    const window = measure.contextWindow;
    if (window !== null && window > 0) {
        cells.push(cell(` of ${formatTokens(window)}`, 'dim'));
    }
    return cells;
}

interface LimitSpec {
    kind: string;
    label: string;
}

function limitGroup(view: UsageView, spec: LimitSpec, width: number): Cell[] {
    const limit = view.measure.limits.find((entry) => entry.kind === spec.kind);
    const tape = tapeCells({
        percent: limit?.percentUsed ?? null,
        width,
        markerPercent: null,
        fill: solid('info'),
    });
    const cells = [cell(`${spec.label} `, 'dim'), ...tape, cell(' ', 'dim')];
    if (limit === undefined) {
        return [...cells, cell(DASH, 'dim')];
    }
    cells.push(cell(formatPercent(limit.percentUsed), 'text'));
    const reset =
        limit.resetsAt === null ? DASH : formatResetTime(limit.resetsAt);
    cells.push(cell(` ${MARKS.arrow} ${reset}`, 'dim'));
    return cells;
}

function joinGroups(groups: readonly Cell[][]): Cell[] {
    const cells: Cell[] = [];
    for (const group of groups) {
        if (cells.length > 0) {
            cells.push(cell(DIVIDER, 'dim'));
        }
        cells.push(...group);
    }
    return cells;
}

function rowWidth(cells: readonly Cell[]): number {
    return displayWidth(cells.map((entry) => entry.text).join(''));
}

function buildRow(view: UsageView, count: number, sizes: TapeSizes): Cell[] {
    const groups = [
        contextGroup(view, sizes.context),
        limitGroup(view, FIVE_HOUR, sizes.limit),
        limitGroup(view, SEVEN_DAY, sizes.limit),
    ];
    return joinGroups(groups.slice(0, count));
}

const ALL_GROUPS = 3;
const GROUP_COUNTS: readonly number[] = [ALL_GROUPS, ALL_GROUPS - 1, 1];

function contextAlone(view: UsageView, columns: number): Cell[] {
    const smallest = SIZES.at(-1)?.context ?? 0;
    let row = buildRow(view, 1, { context: 0, limit: 0 });
    for (let width = smallest - 1; width >= 0; width -= 1) {
        row = buildRow(view, 1, { context: width, limit: 0 });
        if (rowWidth(row) <= columns) {
            break;
        }
    }
    return row;
}

/**
 * The row for a window of this many columns. Counts of groups are tried from
 * all three down to the context gauge alone; at each count every tape size is
 * tried, longest first. The gauge alone then loses tape cells one by one.
 */
export function buildUsageRow(view: UsageView, columns: number): Cell[] {
    for (const count of GROUP_COUNTS) {
        for (const sizes of SIZES) {
            const row = buildRow(view, count, sizes);
            if (rowWidth(row) <= columns) {
                return row;
            }
        }
    }
    return contextAlone(view, columns);
}

type Table = ReturnType<Ui['elements']>;
type Tree = ReturnType<Table['Box']>;

interface Placement {
    view: UsageView & { theme: Theme };
    columns: number;
}

/** The usage row drawn as Text cells, in a column above the given row. */
export function aboveRow(table: Table, at: Placement, below: Tree): Tree {
    const { view, columns } = at;
    const cells = buildUsageRow(view, columns);
    const usage = table.Box({
        flexDirection: 'row',
        children: cells.map((entry) => {
            const props: Parameters<Table['Text']>[0] = {
                children: [entry.text],
                color: view.theme.colors[entry.role],
                wrap: 'truncate-end',
            };
            if (entry.bold === true) {
                props.weight = 'bold';
            }
            return table.Text(props);
        }),
    });
    return table.Box({ flexDirection: 'column', children: [usage, below] });
}
