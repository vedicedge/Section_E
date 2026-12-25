import 'server-only';
import { query } from './db';
import { newId } from './crypto';
import { todayISO, addDays } from './time';
import type { KeyDate, KeyDateKind } from './coming-up';

/** Admin-entered dates: exams, TOD presentations, quizzes and events (feeds "Coming up", the countdown and, for exams, the timetable). */

const COLUMNS = 'id, kind, subject, title, on_date, at_time, details';
type Row = { id: string; kind: KeyDateKind; subject: string | null; title: string; on_date: string; at_time: string | null; details: string };

const toKeyDate = (r: Row): KeyDate => ({ id: r.id, kind: r.kind, subject: r.subject, title: r.title, onDate: r.on_date, atTime: r.at_time, details: r.details });

async function datesFrom(day: string): Promise<KeyDate[]> {
  const rows = await query<Row>(`SELECT ${COLUMNS} FROM key_dates WHERE on_date >= $1 ORDER BY on_date, at_time NULLS LAST`, [day]);
  return rows.map(toKeyDate);
}

/** Every exam saved, past ones too (for the timetable, which shows past weeks). */
export async function savedExams(): Promise<KeyDate[]> {
  return (await query<Row>(`SELECT ${COLUMNS} FROM key_dates WHERE kind = 'exam'`)).map(toKeyDate);
}

/** Admin list: everything from a week ago onwards (older dates are history). */
export const listKeyDatesForAdmin = (today = todayISO()) => datesFrom(addDays(today, -7));

/** Dates from today on (for the student views). */
export async function upcomingKeyDates(today = todayISO()): Promise<KeyDate[]> {
  try {
    return await datesFrom(today);
  } catch {
    return []; // not worth failing the landing page over
  }
}

export interface KeyDateInput {
  kind: KeyDateKind;
  subject: string | null;
  title: string;
  onDate: string;
  atTime: string | null;
  details: string;
}

/** All or nothing: a pasted exam schedule is saved whole or not at all. */
export async function addKeyDates(items: KeyDateInput[]) {
  await query(
    `INSERT INTO key_dates (id, kind, subject, title, on_date, at_time, details)
     SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::date[], $6::text[], $7::text[])`,
    [items.map(() => newId()), items.map((d) => d.kind), items.map((d) => d.subject), items.map((d) => d.title), items.map((d) => d.onDate), items.map((d) => d.atTime), items.map((d) => d.details)],
  );
}

export async function deleteKeyDate(id: string) {
  await query('DELETE FROM key_dates WHERE id = $1', [id]);
}
