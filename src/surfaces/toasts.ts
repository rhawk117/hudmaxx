/**
 * Toasts: announces events once per occurrence from event hooks. A cache miss
 * names its cause and the tokens rewritten; a warm cache close to going cold
 * warns once while no turn runs; a tool loop warns once per turn. The toasts atom remembers what was already
 * announced. Nothing here draws.
 */
import type { EngineInterface } from 'claude-code';

import { createClock } from '../adapter/clock';
import type { Clock } from '../adapter/clock';
import { createState } from '../adapter/state';
import type { HudState as State } from '../adapter/state';
import { createUi } from '../adapter/ui';
import type { Ui } from '../adapter/ui';
import { formatMoney, formatResetTime, formatTokens } from '../render/format';
import { summarizeCache } from '../signals/cache';
import type { CacheMiss } from '../signals/cache';
import type { HudConfig } from '../signals/config';
import { recacheCost } from '../signals/cost';
import { computePace, FIVE_HOUR_MS, SEVEN_DAY_MS } from '../signals/pace';
import type { Pace } from '../signals/pace';

const MS_PER_SECOND = 1000;
const MS_PER_HOUR = 3_600_000;
const RATIO_DIGITS = 1;

interface PaceWindow {
    kind: string;
    label: string;
    windowMs: number;
}

const PACE_WINDOWS: readonly PaceWindow[] = [
    { kind: 'five_hour', label: '5h', windowMs: FIVE_HOUR_MS },
    { kind: 'seven_day', label: '7d', windowMs: SEVEN_DAY_MS },
];

export interface ToastDeps {
    state: State;
    ui: Ui;
    clock: Clock;
}

function createDeps($: EngineInterface): ToastDeps {
    return {
        state: createState($),
        ui: createUi($),
        clock: createClock($),
    };
}

export function missToast(miss: CacheMiss): string {
    return `cache miss (${miss.cause}): ${formatTokens(miss.tokensRewritten)} rewritten`;
}

async function announceMiss(deps: ToastDeps): Promise<void> {
    const { requests } = await deps.state.step.get();
    const now = await deps.clock.now();
    const miss = summarizeCache(requests, now).misses.at(-1);
    if (miss === undefined) {
        return;
    }
    const { lastMissAt } = await deps.state.toasts.get();
    if (lastMissAt !== null && miss.at <= lastMissAt) {
        return;
    }
    await deps.state.toasts.update((current) => ({
        ...current,
        lastMissAt: miss.at,
    }));
    deps.ui.toast(missToast(miss));
}

export async function announceCacheMiss($: EngineInterface): Promise<void> {
    try {
        await announceMiss(createDeps($));
    } catch {
        // NOTE:: a toast that fails must never break the step.
    }
}

export interface ColdInput {
    msLeft: number | null;
    isTurnRunning: boolean;
    warnedFor: number | null;
    lastRequestAt: number | null;
    warnSeconds: number;
}

export function shouldWarnCold(input: ColdInput): boolean {
    if (input.isTurnRunning || input.msLeft === null) {
        return false;
    }
    if (input.msLeft <= 0 || input.lastRequestAt === null) {
        return false;
    }
    if (input.warnedFor === input.lastRequestAt) {
        return false;
    }
    return input.msLeft <= input.warnSeconds * MS_PER_SECOND;
}

export function coldToast(msLeft: number, cost: number | null): string {
    const seconds = Math.ceil(msLeft / MS_PER_SECOND);
    const text = `cache goes cold in ${String(seconds)}s`;
    if (cost === null) {
        return text;
    }
    return `${text}, re-cache API-eq ${formatMoney(cost)}`;
}

async function announceCold(deps: ToastDeps, config: HudConfig): Promise<void> {
    const { state, clock, ui } = deps;
    const turn = await state.turn.get();
    const step = await state.step.get();
    const { coldWarnedFor } = await state.toasts.get();
    const now = await clock.now();
    const cache = summarizeCache(step.requests, now);
    const isWarning = shouldWarnCold({
        msLeft: cache.msLeft,
        isTurnRunning: turn.isRunning,
        warnedFor: coldWarnedFor,
        lastRequestAt: step.lastRequestAt,
        warnSeconds: config.thresholds.cacheColdToastSeconds,
    });
    if (!isWarning || cache.msLeft === null) {
        return;
    }
    const session = await state.session.get();
    const cost = recacheCost(cache.recacheTokens, session.model ?? step.model, {
        ttlMs: cache.ttlMs,
        isFastMode: session.isFastMode === true,
    });
    await state.toasts.update((current) => ({
        ...current,
        coldWarnedFor: step.lastRequestAt,
    }));
    ui.toast(coldToast(cache.msLeft, cost));
}

export async function announceCacheCold(
    $: EngineInterface,
    config: HudConfig,
): Promise<void> {
    try {
        await announceCold(createDeps($), config);
    } catch {
        // NOTE:: a toast that fails must never break the ticker.
    }
}

export function loopToast(loop: { tool: string; count: number }): string {
    return `loop: ${loop.tool} called ${String(loop.count)} times with the same input`;
}

async function announceLoopWith(deps: ToastDeps): Promise<void> {
    const { loop } = await deps.state.tools.get();
    if (loop === null) {
        return;
    }
    const { number } = await deps.state.turn.get();
    const { loopWarnedTurn } = await deps.state.toasts.get();
    if (loopWarnedTurn === number) {
        return;
    }
    await deps.state.toasts.update((current) => ({
        ...current,
        loopWarnedTurn: number,
    }));
    deps.ui.toast(loopToast(loop));
}

export async function announceLoop($: EngineInterface): Promise<void> {
    try {
        await announceLoopWith(createDeps($));
    } catch {
        // NOTE:: a toast that fails must never break the tool call.
    }
}

export function paceToast(pace: Pace): string {
    const ratio = pace.ratio.toFixed(RATIO_DIGITS);
    return `usage pace ${ratio}x (${String(Math.round(pace.percentUsed))}% used)`;
}

interface PaceLimits {
    ratioLimit: number;
    resetMinMs: number;
}

function isPaceHot(pace: Pace | null, limits: PaceLimits): pace is Pace {
    if (pace === null) {
        return false;
    }
    return (
        pace.ratio > limits.ratioLimit && pace.msToReset >= limits.resetMinMs
    );
}

async function announcePaceWith(
    deps: ToastDeps,
    config: HudConfig,
): Promise<void> {
    const { state, clock, ui } = deps;
    const { limits } = await state.measure.get();
    const now = await clock.now();
    const bounds: PaceLimits = {
        ratioLimit: config.thresholds.paceRatioLimit,
        resetMinMs: config.thresholds.paceResetMinHours * MS_PER_HOUR,
    };
    const paces = PACE_WINDOWS.map((window) => ({
        window,
        pace: computePace(
            limits.find((entry) => entry.kind === window.kind) ?? null,
            window.windowMs,
            now,
        ),
    }));
    const hot = paces.find((entry) => isPaceHot(entry.pace, bounds));
    const { isPaceWarned } = await state.toasts.get();
    if (hot === undefined || !isPaceHot(hot.pace, bounds)) {
        if (isPaceWarned) {
            await state.toasts.update((current) => ({
                ...current,
                isPaceWarned: false,
            }));
        }
        return;
    }
    if (isPaceWarned) {
        return;
    }
    await state.toasts.update((current) => ({
        ...current,
        isPaceWarned: true,
    }));
    const reset = formatResetTime(now + hot.pace.msToReset);
    ui.toast(`${hot.window.label}: ${paceToast(hot.pace)}, resets ${reset}`);
}

export async function announcePace(
    $: EngineInterface,
    config: HudConfig,
): Promise<void> {
    try {
        await announcePaceWith(createDeps($), config);
    } catch {
        // NOTE:: a toast that fails must never break the usage sample.
    }
}
