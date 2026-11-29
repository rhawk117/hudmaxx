/**
 * Short display forms for token counts, durations, money, percentages and times.
 * Pure: numbers in, strings out. Times render in America/New_York.
 */

const TIME_ZONE = 'America/New_York';
const THOUSAND = 1000;
const MILLION = 1_000_000;
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const MS_PER_MINUTE = MS_PER_SECOND * SECONDS_PER_MINUTE;
const MS_PER_HOUR = MS_PER_MINUTE * MINUTES_PER_HOUR;
const SUB_CENT = 0.01;
const SUB_CENT_DIGITS = 3;
const CENT_DIGITS = 2;
const PAD_WIDTH = 2;

/** Elapsed time as m:ss, for example 0:23; a negative span reads 0:00. */
export function formatElapsed(ms: number): string {
    const total = Math.floor(Math.max(0, ms) / MS_PER_SECOND);
    const minutes = String(Math.floor(total / SECONDS_PER_MINUTE));
    const seconds = String(total % SECONDS_PER_MINUTE);
    return `${minutes}:${seconds.padStart(PAD_WIDTH, '0')}`;
}

const clockFormat = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
});

const resetFormat = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    timeZoneName: 'short',
});

const dayFormat = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
});

function oneDecimal(value: number): string {
    return value.toFixed(1).replace(/\.0$/, '');
}

function pad2(value: number): string {
    return String(value).padStart(PAD_WIDTH, '0');
}

function part(
    parts: Intl.DateTimeFormatPart[],
    type: Intl.DateTimeFormatPartTypes,
): string {
    return parts.find((p) => p.type === type)?.value ?? '';
}

export function formatTokens(count: number): string {
    if (count >= MILLION) {
        return `${oneDecimal(count / MILLION)}M`;
    }
    if (count >= THOUSAND) {
        return `${oneDecimal(count / THOUSAND)}k`;
    }
    return String(Math.round(count));
}

export function formatDuration(ms: number): string {
    if (ms < MS_PER_SECOND) {
        return `${String(Math.round(ms))}ms`;
    }
    if (ms < MS_PER_MINUTE) {
        return `${(ms / MS_PER_SECOND).toFixed(1)}s`;
    }
    const totalSeconds = Math.floor(ms / MS_PER_SECOND);
    if (ms < MS_PER_HOUR) {
        const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
        return `${String(minutes)}m${pad2(totalSeconds % SECONDS_PER_MINUTE)}s`;
    }
    const totalMinutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
    const hours = Math.floor(totalMinutes / MINUTES_PER_HOUR);
    return `${String(hours)}h${pad2(totalMinutes % MINUTES_PER_HOUR)}m`;
}

export function formatMoney(usd: number): string {
    const digits = usd < SUB_CENT ? SUB_CENT_DIGITS : CENT_DIGITS;
    return `$${usd.toFixed(digits)}`;
}

export function formatPercent(percent: number): string {
    return `${String(Math.round(percent))}%`;
}

export function formatClock(at: number): string {
    return clockFormat.format(new Date(at));
}

export function formatResetTime(at: number): string {
    const date = new Date(at);
    const parts = resetFormat.formatToParts(date);
    const hour = part(parts, 'hour');
    const minute = part(parts, 'minute');
    const time = `${hour}:${minute}`;
    if (dayFormat.format(date) === dayFormat.format(new Date())) {
        return `${time} ${part(parts, 'timeZoneName')}`;
    }
    return `${part(parts, 'weekday')} ${time}`;
}
