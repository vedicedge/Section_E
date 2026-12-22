import 'server-only';
import { getTimetable, type TimetableState } from './timetable/service';
import type { Session } from './timetable/parse';
import { matchSubject, type SubjectRef } from './timetable/match';
import { activePlanSummaries, planStatus, type PlanSummary } from './seating/repo';
import type { DueContext } from './homework/due';
import { addDays, minutesNow, todayISO, toMinutes, weekdayOf } from './time';

export interface DaySchedule {
  date: string;
  sessions: (Session & { planId: string | null; planCode: string | null; planTitle: string | null })[];
}

/** Sessions that apply to a calendar date: dated rows, or weekday rows of a recurring timetable. */
export function sessionsOn(sessions: Session[], date: string): Session[] {
  const dated = sessions.some((s) => s.date);
  return sessions.filter((s) => (dated ? s.date === date : s.day === weekdayOf(date)));
}

/** The seating plan a session belongs to on `date`: an exam plan for exams, else its class plan. */
export function pickPlan(session: Session, plans: PlanSummary[], date: string): PlanSummary | null {
  const valid = plans.filter((p) => planStatus(p, date) === 'current');
  const exam = session.status === 'exam' ? matchSubject(session.text, valid.filter((p) => p.kind === 'exam')) : null;
  return exam ?? matchSubject(session.text, valid.filter((p) => p.kind === 'class')) ?? matchSubject(session.text, valid);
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

export async function upcomingSchedule(days = 7): Promise<{ state: TimetableState; days: DaySchedule[] }> {
  const [state, plans] = await Promise.all([getTimetable(), activePlanSummaries()]);
  if ((state.status !== 'ok' && state.status !== 'stale') || !state.data.detection.ok) return { state, days: [] };
  const today = todayISO();
  const out: DaySchedule[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    const list = sessionsOn(state.data.sessions, date);
    if (!list.length) continue;
    out.push({
      date,
      sessions: list.map((s) => {
        const plan = pickPlan(s, plans, date);
        return { ...s, planId: plan?.id ?? null, planCode: plan?.code ?? null, planTitle: plan?.title ?? null };
      }),
    });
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
