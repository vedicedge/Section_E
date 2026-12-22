import 'server-only';
import { cache } from 'react';
import { query, queryOne, transaction } from '../db';
import { newId } from '../crypto';
import { HttpError } from '../http';
import { subjectKey } from '../names';
import { classContext } from '../schedule';
import { activePlanSummaries } from '../seating/repo';
import { addDays, todayISO } from '../time';
import { bucketOf, compareDue, resolveDue, type DueBucket, type DueContext, type DueMode, type ResolvedDue } from './due';

export interface HomeworkRecord {
  id: string;
  subjectCode: string;
  subjectTitle: string;
  title: string;
  details: string;
  givenOn: string;
  dueMode: DueMode;
  dueDate: string | null;
  dueTime: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HomeworkView extends HomeworkRecord {
  due: ResolvedDue;
  bucket: DueBucket;
}

interface HomeworkRow {
  id: string;
  subject_code: string;
  subject_title: string;
  title: string;
  details: string;
  given_on: string;
  due_mode: DueMode;
  due_date: string | null;
  due_time: string | null;
  created_at: Date;
  updated_at: Date;
}

function toRecord(r: HomeworkRow): HomeworkRecord {
  return {
    id: r.id,
    subjectCode: r.subject_code,
    subjectTitle: r.subject_title,
    title: r.title,
    details: r.details,
    givenOn: r.given_on,
    dueMode: r.due_mode,
    dueDate: r.due_date,
    dueTime: r.due_time,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

/* ------------------------------------------------------------ subjects */

export interface SubjectOption {
  code: string;
  title: string;
}

/** Subjects homework can be set for: the class seating plans' codes (one per code). */
export async function homeworkSubjects(): Promise<SubjectOption[]> {
  const plans = await activePlanSummaries();
  const seen = new Map<string, SubjectOption>();
  for (const p of plans) if (p.kind === 'class' && !seen.has(p.code.toUpperCase())) seen.set(p.code.toUpperCase(), { code: p.code, title: p.title });
  return [...seen.values()];
}

/* ------------------------------------------------------ due resolution */

/** The timetable matched to the class plans, for "next class" deadlines (once per page). */
export const loadDueContext = cache(async (): Promise<DueContext | null> => {
  return classContext((await activePlanSummaries()).filter((p) => p.kind === 'class'));
});

/**
 * Resolves deadlines and refreshes the stored snapshot of next-class dates, so they survive a
 * later timetable outage.
 */
export async function resolveAll(records: HomeworkRecord[], ctx: DueContext | null, today = todayISO()): Promise<HomeworkView[]> {
  const views = records.map((r) => {
    const due = resolveDue(r, ctx, today);
    return { ...r, due, bucket: bucketOf(due, today) };
  });
  // New next-class dates are saved; a date the timetable now contradicts (class cancelled) is cleared.
  const stale = views.filter(
    (v) =>
      v.dueMode === 'next_class' &&
      ((v.due.source === 'timetable' && (v.due.date !== v.dueDate || v.due.time !== v.dueTime)) || (v.due.source === 'unknown' && v.dueDate !== null)),
  );
  if (stale.length) {
    // Guarded so a read racing an admin edit can't write a deadline computed for the old subject/day.
    await query(
      `UPDATE homework h SET due_date = v.due_date, due_time = v.due_time
         FROM unnest($1::text[], $2::date[], $3::text[], $4::date[], $5::text[]) AS v(id, due_date, due_time, given_on, subject_code)
        WHERE h.id = v.id AND h.due_mode = 'next_class' AND h.given_on = v.given_on AND h.subject_code = v.subject_code`,
      [stale.map((v) => v.id), stale.map((v) => v.due.date), stale.map((v) => v.due.time), stale.map((v) => v.givenOn), stale.map((v) => v.subjectCode)],
    );
  }
  return views.sort(compareDue);
}

/* ------------------------------------------------------------- queries */

/** Homework that can still matter: given in the last `days` days, or due from `days` ago onwards (undated items age out by their given date). */
export async function recentHomework(days = 45): Promise<HomeworkRecord[]> {
  const since = addDays(todayISO(), -days);
  const rows = await query<HomeworkRow>(
    `SELECT * FROM homework WHERE given_on >= $1 OR due_date >= $1 ORDER BY given_on DESC, created_at DESC LIMIT 500`,
    [since],
  );
  return rows.map(toRecord);
}

/** Posted homework by id, resolved against the timetable (ids that no longer exist are skipped). */
export async function homeworkByIds(ids: string[]): Promise<HomeworkView[]> {
  if (!ids.length) return [];
  const [rows, ctx] = await Promise.all([query<HomeworkRow>(`SELECT * FROM homework WHERE id = ANY($1::text[])`, [ids]), loadDueContext()]);
  return resolveAll(rows.map(toRecord), ctx);
}

export async function getHomework(id: string): Promise<HomeworkRecord | null> {
  const row = await queryOne<HomeworkRow>('SELECT * FROM homework WHERE id = $1', [id]);
  return row ? toRecord(row) : null;
}

async function doneIds(rollNo: string): Promise<Set<string>> {
  const rows = await query<{ homework_id: string }>('SELECT homework_id FROM homework_done WHERE roll_no = $1', [rollNo]);
  return new Set(rows.map((r) => r.homework_id));
}

/** Who ticked off which of these items: roll number → item ids. */
export async function doneByStudent(homeworkIds: string[]): Promise<Map<string, Set<string>>> {
  const rows = await query<{ roll_no: string; homework_id: string }>('SELECT roll_no, homework_id FROM homework_done WHERE homework_id = ANY($1::text[])', [homeworkIds]);
  const out = new Map<string, Set<string>>();
  for (const r of rows) out.set(r.roll_no, (out.get(r.roll_no) ?? new Set()).add(r.homework_id));
  return out;
}

/** How many students on the active roster ticked off each item. */
export async function doneCounts(): Promise<Map<string, number>> {
  const rows = await query<{ homework_id: string; n: number }>(
    'SELECT d.homework_id, count(*)::int AS n FROM homework_done d JOIN students st ON st.roll_no = d.roll_no AND st.active GROUP BY d.homework_id',
  );
  return new Map(rows.map((r) => [r.homework_id, Number(r.n)]));
}

export async function setDone(homeworkId: string, rollNo: string, done: boolean) {
  const exists = await queryOne<{ id: string }>('SELECT id FROM homework WHERE id = $1', [homeworkId]);
  if (!exists) throw new HttpError(404, 'That homework no longer exists.', 'not_found');
  if (done) {
    await query('INSERT INTO homework_done (homework_id, roll_no) VALUES ($1, $2) ON CONFLICT DO NOTHING', [homeworkId, rollNo]);
  } else {
    await query('DELETE FROM homework_done WHERE homework_id = $1 AND roll_no = $2', [homeworkId, rollNo]);
  }
}

/** Resolved homework for one student, with their own "done" ticks. */
export async function homeworkForStudent(rollNo: string) {
  const [records, done, ctx] = await Promise.all([recentHomework(), doneIds(rollNo), loadDueContext()]);
  const views = await resolveAll(records, ctx);
  return views.map((v) => ({ ...v, done: done.has(v.id) }));
}

/** Homework due on a given date (default tomorrow), resolved against the timetable. */
export async function homeworkDueOn(date: string): Promise<HomeworkView[]> {
  const [records, ctx] = await Promise.all([recentHomework(), loadDueContext()]);
  const views = await resolveAll(records, ctx);
  return views.filter((v) => v.due.date === date);
}

/* ---------------------------------------------------------- mutations */

export interface HomeworkInput {
  subjectCode: string;
  subjectTitle: string;
  title: string;
  details: string;
  givenOn: string;
  dueMode: DueMode;
  dueDate: string | null;
  dueTime: string | null;
}

function validate(input: HomeworkInput) {
  if (input.dueMode === 'date' && !input.dueDate) throw new HttpError(422, `${input.subjectCode}: pick a due date.`, 'invalid');
  if (input.dueMode === 'date' && input.dueDate! < input.givenOn) {
    throw new HttpError(422, `${input.subjectCode}: the due date is before the day it was given.`, 'invalid');
  }
}

/** Creates one or more homework items; next-class deadlines get an initial snapshot. */
export async function createHomework(items: HomeworkInput[]): Promise<HomeworkView[]> {
  items.forEach(validate);
  const ctx = await loadDueContext();
  const ids: string[] = [];
  await transaction(async (tx) => {
    for (const item of items) {
      const id = newId();
      ids.push(id);
      let { dueDate, dueTime } = item;
      if (item.dueMode === 'next_class') {
        const due = resolveDue({ ...item, dueDate: null, dueTime: null }, ctx);
        dueDate = due.date;
        dueTime = due.time;
      }
      await tx.query(
        `INSERT INTO homework (id, subject_code, subject_title, title, details, given_on, due_mode, due_date, due_time)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, item.subjectCode, item.subjectTitle, item.title, item.details, item.givenOn, item.dueMode, dueDate, dueTime],
      );
    }
  });
  const rows = await query<HomeworkRow>(`SELECT * FROM homework WHERE id = ANY($1::text[])`, [ids]);
  return resolveAll(rows.map(toRecord), ctx);
}

export async function updateHomework(id: string, input: HomeworkInput): Promise<HomeworkView> {
  validate(input);
  const [ctx, prev] = await Promise.all([loadDueContext(), getHomework(id)]);
  if (!prev) throw new HttpError(404, 'That homework no longer exists.', 'not_found');
  let { dueDate, dueTime } = input;
  if (input.dueMode === 'next_class') {
    // Editing the wording shouldn't lose the known deadline while the timetable is unavailable.
    const sameDeadline =
      prev.dueMode === 'next_class' && prev.givenOn === input.givenOn && subjectKey(prev.subjectCode) === subjectKey(input.subjectCode);
    const due = resolveDue(
      { ...input, dueDate: sameDeadline ? prev.dueDate : null, dueTime: sameDeadline ? prev.dueTime : null },
      ctx,
      todayISO(),
    );
    dueDate = due.date;
    dueTime = due.time;
  }
  const row = await queryOne<HomeworkRow>(
    `UPDATE homework SET subject_code=$2, subject_title=$3, title=$4, details=$5, given_on=$6, due_mode=$7, due_date=$8, due_time=$9, updated_at=now()
     WHERE id=$1 RETURNING *`,
    [id, input.subjectCode, input.subjectTitle, input.title, input.details, input.givenOn, input.dueMode, dueDate, dueTime],
  );
  if (!row) throw new HttpError(404, 'That homework no longer exists.', 'not_found');
  return (await resolveAll([toRecord(row)], ctx))[0]!;
}

export async function deleteHomework(id: string) {
  await query('DELETE FROM homework WHERE id = $1', [id]);
}

/** Admin list: everything recent, resolved, with how many students ticked each off. */
export async function homeworkForAdmin() {
  const [records, counts, ctx] = await Promise.all([recentHomework(90), doneCounts(), loadDueContext()]);
  const views = await resolveAll(records, ctx);
  // Students stop seeing undated items 45 days after they were given; file them with the past ones.
  const cutoff = addDays(todayISO(), -45);
  return views.map((v) => ({
    ...v,
    bucket: v.bucket === 'undated' && v.givenOn < cutoff ? ('past' as const) : v.bucket,
    doneCount: counts.get(v.id) ?? 0,
  }));
}

/* --------------------------------------------------- cheap counters */

/**
 * Items a student hasn't ticked off that are due between two dates (stored deadline snapshot — cheap enough
 * for the header on every page; the Alerts page itself resolves against the live timetable).
 */
export async function pendingDueCount(rollNo: string, from: string, to: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    `SELECT count(*)::int AS n FROM homework h
     WHERE h.due_date BETWEEN $2 AND $3 AND NOT EXISTS (SELECT 1 FROM homework_done d WHERE d.homework_id = h.id AND d.roll_no = $1)`,
    [rollNo, from, to],
  );
  return Number(row?.n ?? 0);
}

/** Homework still open for the section: due today or later, or with the date still to be confirmed. */
export async function openHomeworkCount(today = todayISO()): Promise<number> {
  const row = await queryOne<{ n: number }>(
    `SELECT count(*)::int AS n FROM homework WHERE due_date >= $1 OR (due_date IS NULL AND given_on >= $2)`,
    [today, addDays(today, -45)],
  );
  return Number(row?.n ?? 0);
}
