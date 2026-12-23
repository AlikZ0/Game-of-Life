import {
  dayKey,
  daysBetween,
  isoWeekKey,
  isoWeekday,
  isValidTimezone,
  localParts,
  periodKeyFor,
} from './period';

describe('period keys', () => {
  it('uses the ISO week-numbering year around New Year', () => {
    expect(isoWeekKey('2024-01-01')).toBe('2024-W01');
    expect(isoWeekKey('2024-12-31')).toBe('2025-W01');
    expect(isoWeekKey('2026-12-31')).toBe('2026-W53');
    expect(isoWeekKey('2027-01-01')).toBe('2026-W53');
    expect(isoWeekKey('2027-01-04')).toBe('2027-W01');
  });

  it('rolls the day over at local midnight', () => {
    const at = new Date('2026-07-25T21:30:00Z');
    expect(dayKey(at)).toBe('2026-07-25');
    expect(dayKey(at, 'Asia/Tashkent')).toBe('2026-07-26'); // UTC+5
    expect(dayKey(at, 'America/New_York')).toBe('2026-07-25');
    expect(localParts(at, 'Asia/Tashkent').hour).toBe(2);
    expect(localParts(new Date('2026-07-25T00:10:00Z')).hour).toBe(0);
  });

  it('derives every cadence in the given zone', () => {
    const at = new Date('2026-07-31T22:00:00Z'); // Saturday 1 August in Moscow
    expect(periodKeyFor('DAILY', at, 'Europe/Moscow')).toBe('2026-08-01');
    expect(periodKeyFor('WEEKLY', at, 'Europe/Moscow')).toBe('2026-W31');
    expect(periodKeyFor('MONTHLY', at, 'Europe/Moscow')).toBe('2026-08');
    expect(periodKeyFor('MONTHLY', at)).toBe('2026-07');
    expect(periodKeyFor('ONE_OFF', at)).toBe('once');
  });

  it('counts days and weekdays from day keys', () => {
    expect(daysBetween('2026-02-27', '2026-03-02')).toBe(3);
    expect(isoWeekday('2026-07-27')).toBe(1);
    expect(isoWeekday('2026-07-26')).toBe(7);
  });

  it('validates IANA zone names', () => {
    expect(isValidTimezone('Europe/Kyiv')).toBe(true);
    expect(isValidTimezone('Mars/Olympus')).toBe(false);
  });
});
