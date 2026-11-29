/**
 * Gauge cells: a bar filled to a percent, with an optional marker cell for
 * the auto-compact threshold. Cells past the marker are dim. Pure; bad input
 * gives a clamped or empty gauge and never throws.
 */
import { GAUGE_GLYPHS, MARKS } from '../palette/glyphs';
import type { ColorRole } from '../palette/themes';

import type { Cell } from './layout';

const PERCENT_MAX = 100;
const CELL_PRIORITY = 1;

export interface GaugeOptions {
    markerPercent: number | null;
    fillRole: ColorRole;
}

function clampPercent(percent: number): number {
    if (!Number.isFinite(percent)) {
        return 0;
    }
    return Math.min(PERCENT_MAX, Math.max(0, percent));
}

function markerIndex(markerPercent: number | null, width: number): number {
    if (markerPercent === null || !Number.isFinite(markerPercent)) {
        return -1;
    }
    const clamped = clampPercent(markerPercent);
    const cell = Math.ceil((clamped * width) / PERCENT_MAX) - 1;
    return Math.min(width - 1, Math.max(0, cell));
}

const CENTRE = 0.5;
const HALF = 50;
const THREE_QUARTERS = 75;
const SEVEN_EIGHTHS = 87.5;

interface ZoneStep {
    limit: number;
    role: ColorRole;
}

const ZONE_STEPS: readonly ZoneStep[] = [
    { limit: HALF, role: 'green' },
    { limit: THREE_QUARTERS, role: 'amber' },
    { limit: SEVEN_EIGHTHS, role: 'red' },
];
const LAST_ZONE: ColorRole = 'pink';

/**
 * The colour of one filled cell by where its centre sits along a gauge of this
 * width: the first half green, then amber to three quarters, red to seven
 * eighths and pink for the last eighth. The last cell is always pink, so a
 * full bar ends in pink at every width.
 */
export function zoneRole(index: number, width: number): ColorRole {
    if (index >= width - 1) {
        return LAST_ZONE;
    }
    const at = ((index + CENTRE) * PERCENT_MAX) / width;
    for (const step of ZONE_STEPS) {
        if (at < step.limit) {
            return step.role;
        }
    }
    return LAST_ZONE;
}

interface Layout {
    filled: number;
    marker: number;
    fillRole: ColorRole;
}

function cellAt(index: number, layout: Layout): Cell {
    const { filled, marker, fillRole } = layout;
    if (index < filled) {
        return {
            text: GAUGE_GLYPHS.filled,
            role: fillRole,
            priority: CELL_PRIORITY,
        };
    }
    if (index === marker) {
        return { text: MARKS.dot, role: 'warn', priority: CELL_PRIORITY };
    }
    const past = marker >= 0 && index > marker;
    return {
        text: GAUGE_GLYPHS.empty,
        role: past ? 'dim' : 'border',
        priority: CELL_PRIORITY,
    };
}

export function gaugeCells(
    percent: number,
    width: number,
    options: GaugeOptions,
): Cell[] {
    if (!Number.isInteger(width) || width <= 0) {
        return [];
    }
    const filled = Math.floor((clampPercent(percent) * width) / PERCENT_MAX);
    const marker = markerIndex(options.markerPercent, width);
    return Array.from({ length: width }, (_, index) =>
        cellAt(index, { filled, marker, fillRole: options.fillRole }),
    );
}
