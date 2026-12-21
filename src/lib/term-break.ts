import { formatClock, formatDay, toLocalInput } from './time';

/**
 * The break between terms: students see one "back on …" page while next term is set up. Admin stays
 * open, and a signed-in admin still sees every student page. Pure functions, unit-tested.
 */

export interface TermBreak {
  on: boolean;
  /** ISO instants: closed from `from` up to, not including, `until`. */
  from: string;
  until: string;
}

/** The first break, already set on the live site. Saving anything in Admin replaces it. */
export const FIRST_BREAK: TermBreak = { on: true, from: '2026-12-30T18:30:00.000Z', until: '2027-01-03T18:30:00.000Z' };

export const MAX_BREAK_DAYS = 60;

export type BreakPhase = 'off' | 'scheduled' | 'active' | 'over';

/** Reads a stored value defensively; null when it isn't a usable break. */
export function parseBreak(raw: unknown): TermBreak | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { on, from, until } = raw as Record<string, unknown>;
  if (typeof on !== 'boolean' || typeof from !== 'string' || typeof until !== 'string') return null;
  if (!(Date.parse(until) > Date.parse(from))) return null;
  return { on, from, until };
}

export function breakPhase(b: TermBreak | null, now: Date): BreakPhase {
  if (!b?.on) return 'off';
  const t = now.getTime();
  if (t < Date.parse(b.from)) return 'scheduled';
  return t < Date.parse(b.until) ? 'active' : 'over';
}

/** Why a break can't be saved, or null when it can. */
export function breakProblem(b: Pick<TermBreak, 'from' | 'until'>): string | null {
  const length = Date.parse(b.until) - Date.parse(b.from);
  if (!Number.isFinite(length)) return 'Choose both dates.';
  if (length <= 0) return 'The site has to come back after the break starts.';
  if (length > MAX_BREAK_DAYS * 86_400_000) return `A break can be at most ${MAX_BREAK_DAYS} days.`;
  return null;
}

/** 'Mon, 4 Jan', with the time only when it isn't midnight: 'Mon, 4 Jan, 9:00 am'. */
export function breakMoment(iso: string): string {
  const [day, time] = toLocalInput(iso).split('T') as [string, string];
  return time === '00:00' ? formatDay(day) : `${formatDay(day)}, ${formatClock(time)}`;
}
