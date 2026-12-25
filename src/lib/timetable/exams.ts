import type { KeyDate } from '../coming-up';
import { weekdayOf } from '../time';
import { matchSubject, type SubjectRef } from './match';
import { parseTimeRange, type Session } from './parse';

/** Exams saved under Dates & exams, as rows of the timetable. Pure, unit-tested. */

/** A class from the sheet or, with `exam`, a saved exam. */
export type TimetableRow = Session & { exam?: Pick<KeyDate, 'title' | 'details'> };

const EXAM_RE = /\b(?:end|mid)[\s-]*term\b|\bexam/i;
/** All the sheet may say on an exam day: that there are exams, or that our room is lent to the HR programme or the second years. */
const PLACEHOLDER_RE = /^(?:(?:end|mid)[\s-]*term|(?:(?:end|mid)[\s-]*term\s+)?exam(?:ination)?s?|booked\s+for\s+pgdm\s+(?:hrm?|ii)\b.*)$/is;

/** Whether a cell fits an exam saved for `time`: a time written in it must be the same one, the time of its column only has to contain it. */
const isAt = (s: Session, time: string | null) =>
  !time || !s.start || s.start === time || (!parseTimeRange(s.text) && s.start < time && time < (s.end ?? ''));

/**
 * The sheet's `sessions` with each saved exam on its day. An exam the sheet has at that time too is shown
 * once; one it has at another time stays beside the saved one, so that a change is never hidden.
 * A weekly timetable has no dates to put exams on, so it stays as it is.
 */
export function withExams(sessions: Session[], dates: KeyDate[], subjects: SubjectRef[]): TimetableRow[] {
  const begins = sessions.reduce<string | null>((first, s) => (s.date && (!first || s.date < first) ? s.date : first), null);
  const exams = dates.filter((d) => begins && d.kind === 'exam' && d.onDate >= begins);
  if (!exams.length) return sessions;

  const repeats = new Set<Session>();
  const rows = exams.map((d): TimetableRow => {
    const subject = d.subject && (matchSubject(d.subject, subjects) ?? { code: d.subject, title: '', aliases: [] });
    const cells = subject ? sessions.filter((s) => s.date === d.onDate && EXAM_RE.test(s.text) && matchSubject(s.text, [subject])) : [];
    const cell = cells.find((s) => isAt(s, d.atTime));
    if (cell) for (const s of cells) repeats.add(s);
    return {
      id: `exam-${d.id}`,
      key: `exam-${d.id}`,
      date: d.onDate,
      day: weekdayOf(d.onDate),
      start: d.atTime ?? cell?.start ?? null,
      // A session that starts at another time says nothing about when the exam ends.
      end: (d.atTime && d.atTime !== cell?.start ? null : cell?.end) ?? null,
      slotLabel: 'Time TBA',
      text: d.subject ?? d.title,
      subject: d.subject,
      faculty: null,
      room: cell?.room ?? null,
      status: 'exam',
      sheet: cell?.sheet ?? '',
      cell: cell?.cell ?? '',
      exam: { title: d.title, details: d.details },
    };
  });
  const days = new Set(exams.map((d) => d.onDate));
  const classes: TimetableRow[] = sessions.filter((s) => !repeats.has(s) && !(s.date && days.has(s.date) && PLACEHOLDER_RE.test(s.text)));
  const at = (r: TimetableRow) => r.start ?? (r.exam ? '99:99' : '');
  return [...classes, ...rows].sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || at(a).localeCompare(at(b)));
}
