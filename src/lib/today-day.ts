import { toMinutes } from './time';

interface DayLike {
  date: string;
  sessions: { start: string | null; end: string | null; status?: string }[];
}

/** A class with no end time on the sheet is assumed to run this long. */
const DEFAULT_LENGTH = 75;
/** Saved exams have no end time either, and run longer. */
const EXAM_LENGTH = 180;

/**
 * Which day "Today in E" shows: today until its last class has ended, then the next day that
 * has classes. `days` are the upcoming days with classes, earliest first; `now` is minutes since
 * midnight in the app's time zone. Cancelled classes count too, so the day doesn't flip early.
 */
export function displayDayIndex(days: DayLike[], today: string, now: number): number {
  const first = days[0];
  if (!first || first.date !== today || days.length < 2) return 0;
  const ends = first.sessions
    .map((s) => toMinutes(s.end) ?? (toMinutes(s.start) === null ? null : toMinutes(s.start)! + (s.status === 'exam' ? EXAM_LENGTH : DEFAULT_LENGTH)))
    .filter((m): m is number => m !== null);
  if (!ends.length) return 0; // no times on the sheet: keep today rather than guess
  return now >= Math.max(...ends) ? 1 : 0;
}
