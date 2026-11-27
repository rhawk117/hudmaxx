/**
 * Short forms for tokens, durations, money, percentages and America/New_York times.
 */
import { describe, expect, test } from 'claude-code/testing';

import {
    formatClock,
    formatDuration,
    formatMoney,
    formatPercent,
    formatResetTime,
    formatTokens,
} from '../src/render/format';

describe('formatTokens', () => {
    test('uses k and M suffixes', () => {
        expect(formatTokens(950)).toBe('950');
        expect(formatTokens(1234)).toBe('1.2k');
        expect(formatTokens(1234567)).toBe('1.2M');
    });
});

describe('formatDuration', () => {
    test('picks ms, s, m and h forms', () => {
        expect(formatDuration(850)).toBe('850ms');
        expect(formatDuration(4200)).toBe('4.2s');
        expect(formatDuration(185000)).toBe('3m05s');
        expect(formatDuration(3720000)).toBe('1h02m');
    });
});

describe('formatMoney and formatPercent', () => {
    test('uses three decimals under a cent and two otherwise', () => {
        expect(formatMoney(0.004)).toBe('$0.004');
        expect(formatMoney(0.42)).toBe('$0.42');
        expect(formatMoney(12.3)).toBe('$12.30');
    });

    test('rounds percentages to whole numbers', () => {
        expect(formatPercent(42.4)).toBe('42%');
        expect(formatPercent(99.6)).toBe('100%');
    });
});

describe('time formats', () => {
    test('formats the clock in New York time', () => {
        expect(formatClock(Date.UTC(2026, 0, 15, 20, 5, 9))).toBe('15:05:09');
    });

    test('shows only the time for today', () => {
        expect(formatResetTime(Date.now())).toMatch(/^\d{2}:\d{2} [A-Z]{2,5}$/);
    });

    test('adds the weekday when not today', () => {
        const at = Date.UTC(2020, 0, 14, 20, 40);
        expect(formatResetTime(at)).toBe('Tue 15:40');
    });
});
