import 'server-only';
import { getTimetable, type TimetableState } from './timetable/service';
import type { Session } from './timetable/parse';
import { withExams, type TimetableRow } from './timetable/exams';
import { matchSubject, type SubjectRef } from './timetable/match';
import { activePlanSummaries, planStatus, type PlanSummary } from './seating/repo';
import type { DueContext } from './homework/due';
import { savedExams } from './key-dates';
import { addDays, minutesNow, todayISO, toMinutes, weekdayOf } from './time';

/** The name a row goes by, and the plan its seat is on. */
interface RowPlan {
  planId: string | null;
  planCode: string | null;
  planTitle: string | null;
}

export interface DaySchedule {
  date: string;
  sessions: (TimetableRow & RowPlan)[];
}

/** Sessions that apply to a calendar date: dated rows, or weekday rows of a recurring timetable. */
export function sessionsOn<T extends Session>(sessions: T[], date: string): T[] {
  const dated = sessions.some((s) => s.date);
  return sessions.filter((s) => (dated ? s.date === date : s.day === weekdayOf(date)));
}

/** The seating plan a session belongs to on `date`: an exam plan for exams, else its class plan. */
export function pickPlan(session: Session, plans: PlanSummary[], date: string): PlanSummary | null {
  const valid = plans.filter((p) => planStatus(p, date) === 'current');
  const exam = session.status === 'exam' ? matchSubject(session.text, valid.filter((p) => p.kind === 'exam')) : null;
  return exam ?? matchSubject(session.text, valid.filter((p) => p.kind === 'class')) ?? matchSubject(session.text, valid);
}

/** A saved exam has a seat only when an exam plan gives one: the seat in class says nothing about the exam hall. */
export function planFor(row: TimetableRow, plans: PlanSummary[], date: string): RowPlan {
  const plan = pickPlan(row, plans, date);
  const named = plan ?? (row.exam ? matchSubject(row.text, plans) : null);
  const seated = row.exam && plan?.kind !== 'exam' ? null : plan;
  return { planId: seated?.id ?? null, planCode: named?.code ?? null, planTitle: named?.title ?? null };
}

/**
 * The timetable with each class matched to one of `subjects`, for finding a subject's next class.
 * Null when the timetable is off, unavailable, or its layout couldn't be read.
 */
export async function classContext(subjects: SubjectRef[]): Promise<DueContext | null> {
  const state = await getTimetable().catch(() => null);
  if (!state || (state.status !== 'ok' && state.status !== 'stale') || !state.data.detection.ok) return null;
  const codes = new Map<string, string | null>();
  return {
    sessions: state.data.sessions,
    subjectOf: (s) => {
      let code = codes.get(s.id);
      if (code === undefined) codes.set(s.id, (code = matchSubject(s.text, subjects)?.code ?? null));
      return code;
    },
  };
}

/** The days ahead that have classes or, with `exams`, saved exams. */
export async function upcomingSchedule(days = 7, opts: { exams?: boolean } = {}): Promise<{ state: TimetableState; days: DaySchedule[] }> {
  const [state, plans, exams] = await Promise.all([getTimetable(), activePlanSummaries(), opts.exams ? savedExams() : []]);
  if ((state.status !== 'ok' && state.status !== 'stale') || !state.data.detection.ok) return { state, days: [] };
  const today = todayISO();
  const rows = withExams(state.data.sessions, exams, plans);
  const out: DaySchedule[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    const list = sessionsOn(rows, date);
    if (list.length) out.push({ date, sessions: list.map((s) => ({ ...s, ...planFor(s, plans, date) })) });
  }
  return { state, days: out };
}

/** The next session that has not ended yet (today) or the first one on a following day. */
export function nextSession(days: DaySchedule[]) {
  const today = todayISO();
  const now = minutesNow();
  for (const day of days) {
    for (const s of day.sessions) {
      if (s.status === 'cancelled') continue;
      const end = toMinutes(s.end) ?? (toMinutes(s.start) ?? 0) + 75;
      if (day.date > today || end > now) return { date: day.date, session: s };
    }
  }
  return null;
}
