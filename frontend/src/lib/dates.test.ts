import { describe, expect, it } from 'vitest';
import { formatDate, formatDay, formatMonth, formatShortDay, formatTime } from './dates';

const now = Date.parse('2026-01-10T00:00:00Z');
const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();

describe('dates in three languages', () => {
  it('says how long ago', () => {
    expect(formatDate(ago(20), 'en', now)).toBe('just now');
    expect(formatDate(ago(-60), 'en', now)).toBe('just now'); // the clock of the phone is slow
    expect(formatDate(ago(60), 'en', now)).toBe('a minute ago');
    expect(formatDate(ago(4 * 60), 'si', now)).toBe('මිනිත්තු 4කට පෙර');
    expect(formatDate(ago(3 * 3600), 'ta', now)).toBe('3 மணிநேரத்திற்கு முன்');
    expect(formatDate(ago(2 * 86400), 'en', now)).toBe('2 days ago');
    expect(formatDate(ago(400 * 86400), 'si', now)).toBe('වසරකට පෙර');
  });

  it('uses the months of the calendar on the wall, not of the poya calendar', () => {
    expect(formatDay('2026-01-15T06:00:00Z', 'si')).toBe('2026 ජනවාරි 15');
    expect(formatDay('2026-12-24T06:00:00Z', 'en')).toBe('24 December 2026');
    expect(formatShortDay('2026-05-01T06:00:00Z', 'ta')).toBe('1 மே');
    expect(formatMonth('2026-12-24T06:00:00Z', 'si')).toBe('2026 දෙසැම්බර්');
  });

  it('changes the day at midnight in Sri Lanka', () => {
    expect(formatDay('2026-12-31T18:29:00Z')).toBe('31 December 2026');
    expect(formatDay('2026-12-31T18:30:00Z')).toBe('1 January 2027');
    expect(formatMonth('2026-12-31T18:30:00Z')).toBe('January 2027');
  });

  it('writes the time with two digits', () => {
    expect(formatTime(new Date(2026, 0, 1, 6, 5))).toBe('06:05');
  });
});
