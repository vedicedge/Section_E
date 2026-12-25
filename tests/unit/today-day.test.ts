import { describe, expect, it } from 'vitest';
import { displayDayIndex } from '@/lib/today-day';

const s = (start: string | null, end: string | null) => ({ start, end });
const today = '2026-12-01';
const tomorrow = { date: '2026-12-02', sessions: [s('09:00', '10:15')] };
const at = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
};

describe('displayDayIndex', () => {
  const todayClasses = { date: today, sessions: [s('09:00', '10:15'), s('15:15', '16:30')] };

  it('shows today while classes are still on, and up to the last class ending', () => {
    expect(displayDayIndex([todayClasses, tomorrow], today, at('08:00'))).toBe(0);
    expect(displayDayIndex([todayClasses, tomorrow], today, at('12:00'))).toBe(0);
    expect(displayDayIndex([todayClasses, tomorrow], today, at('16:29'))).toBe(0);
  });

  it('moves to the next class day once the last class has ended', () => {
    expect(displayDayIndex([todayClasses, tomorrow], today, at('16:30'))).toBe(1);
    expect(displayDayIndex([todayClasses, tomorrow], today, at('21:00'))).toBe(1);
  });

  it('uses the latest end time, whatever order the classes come in', () => {
    const shuffled = { date: today, sessions: [s('15:15', '16:30'), s('09:00', '10:15')] };
    expect(displayDayIndex([shuffled, tomorrow], today, at('11:00'))).toBe(0);
  });

  it('assumes 75 minutes when a class has a start but no end', () => {
    const noEnd = { date: today, sessions: [s('14:00', null)] };
    expect(displayDayIndex([noEnd, tomorrow], today, at('15:14'))).toBe(0);
    expect(displayDayIndex([noEnd, tomorrow], today, at('15:15'))).toBe(1);
  });

  it('allows three hours for an exam, whose end is not known', () => {
    const exam = { date: today, sessions: [{ ...s('14:00', null), status: 'exam' }] };
    expect(displayDayIndex([exam, tomorrow], today, at('16:59'))).toBe(0);
    expect(displayDayIndex([exam, tomorrow], today, at('17:00'))).toBe(1);
  });

  it('keeps today when the sheet has no times at all', () => {
    expect(displayDayIndex([{ date: today, sessions: [s(null, null)] }, tomorrow], today, at('23:00'))).toBe(0);
  });

  it('keeps today when there is no later class day to show', () => {
    expect(displayDayIndex([todayClasses], today, at('20:00'))).toBe(0);
  });

  it('leaves a list that does not start today alone (no classes today)', () => {
    expect(displayDayIndex([tomorrow], today, at('09:30'))).toBe(0);
    expect(displayDayIndex([], today, at('09:30'))).toBe(0);
  });
});
