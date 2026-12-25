import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** The data layer against a real (embedded) Postgres in a throwaway folder. Only the push service is faked. */

vi.hoisted(() => {
  process.env.DATABASE_URL = '';
  process.env.POSTGRES_URL = '';
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'test-public';
  process.env.VAPID_PRIVATE_KEY = 'test-private';
});
const pushes = vi.hoisted(() => [] as { endpoint: string; title: string; body: string }[]);
vi.mock('web-push', () => ({
  default: {
    setVapidDetails: () => {},
    sendNotification: async (sub: { endpoint: string }, body: string) => {
      pushes.push({ endpoint: sub.endpoint, ...JSON.parse(body) });
    },
  },
}));

const dir = mkdtempSync(join(tmpdir(), 'section-e-test-'));
process.env.PGLITE_DIR = dir;

const { env } = await import('@/lib/env');
(env as { pgliteDir: string }).pgliteDir = dir;
const { query, queryOne } = await import('@/lib/db');
const { getSetting, setSetting, patchSetting } = await import('@/lib/settings');
const { addDays, todayISO } = await import('@/lib/time');

const ROLLS = ['26PGDM901', '26PGDM902', '26PGDM903'];
/** Every statement run outside a transaction since the last reset. */
const statements: { sql: string; rows: unknown[] }[] = [];
let db: PGlite;
let afterRead: (() => Promise<unknown>) | null = null;

beforeAll(async () => {
  const original = PGlite.prototype.query;
  vi.spyOn(PGlite.prototype, 'query').mockImplementation(async function (this: PGlite, ...args: Parameters<PGlite['query']>) {
    db = this;
    const result = await original.apply(this, args);
    statements.push({ sql: args[0], rows: result.rows });
    if (afterRead && args[0].startsWith('SELECT value FROM app_settings')) {
      const run = afterRead;
      afterRead = null;
      await run();
    }
    return result as never;
  });
  for (const [i, roll] of ROLLS.entries()) {
    await query(`INSERT INTO students (roll_no, name, source, email, pin_hash) VALUES ($1, $2, 'seating', $3, 'x')`, [roll, `Student ${i}`, `s${i}@example.com`]);
  }
}, 60_000);

afterAll(async () => {
  vi.restoreAllMocks();
  await db?.close();
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  statements.length = 0;
  pushes.length = 0;
  afterRead = null;
});

const ran = (pattern: RegExp) => statements.filter((s) => pattern.test(s.sql)).length;

describe('settings', () => {
  it('patches only the named fields', async () => {
    await setSetting('t.patch', { a: 1, b: { c: 2 } });
    await patchSetting('t.patch', { a: null, d: [1, 2] });
    expect(await getSetting('t.patch')).toEqual({ a: null, b: { c: 2 }, d: [1, 2] });
  });
  it('starts a setting that does not exist yet', async () => {
    await patchSetting('t.new', { a: 1 });
    expect(await getSetting('t.new')).toEqual({ a: 1 });
  });
});

describe('homework inbox', () => {
  it('keeps a key made while a check-in was being saved', async () => {
    const { ingestEmails, rotateInboxKey, verifyInboxKey } = await import('@/lib/homework/inbox');
    await rotateInboxKey();
    let latest: string | null = null;
    afterRead = async () => void (latest = await rotateInboxKey());
    await ingestEmails([]);
    latest ??= await rotateInboxKey();
    expect(await verifyInboxKey(latest)).toBe(true);
  });
});

describe('timetable copy', () => {
  async function workbook(): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Timetable');
    ws.addRow(['Date', 'Section', '9:00 - 10:15', '10:30 - 11:45']);
    for (const d of [1, 2]) {
      const date = new Date(`${addDays(todayISO(), d)}T00:00:00Z`);
      ws.addRow([date, 'D', 'OM', 'TOD']);
      ws.addRow([date, 'E', 'SM\nProf. Test Faculty\nRoom 101', 'CF']);
    }
    return Buffer.from(await wb.xlsx.writeBuffer());
  }
  const modifiedAt = '2026-12-20T10:00:00.000Z';

  it('is served without loading the stored workbook, and check-ins keep that workbook', async () => {
    const { getTimetable, ingestWorkbook, relayHeartbeat, saveTimetableConfig } = await import('@/lib/timetable/service');
    await saveTimetableConfig({ mode: 'relay' });
    const bytes = await workbook();
    await ingestWorkbook('relay', { bytes, fileName: 't.xlsx', modifiedAt, via: 'test' });
    statements.length = 0;

    const state = await getTimetable();
    expect(state.status).toBe('ok');
    expect('data' in state && state.data.sessions.length).toBe(4);
    expect(await relayHeartbeat(modifiedAt)).toBe(true);
    expect(JSON.stringify(statements.map((s) => s.rows))).not.toContain(bytes.toString('base64').slice(0, 200));

    const saved = await queryOne<{ raw: string }>(`SELECT value->>'raw' AS raw FROM app_settings WHERE key = 'timetable.cache'`);
    expect(saved?.raw).toBe(bytes.toString('base64'));
  });

  it('loads the grid of the sheet only for the page that shows it, and keeps it when the same file comes again', async () => {
    const { getTimetable, getTimetableSheets, ingestWorkbook } = await import('@/lib/timetable/service');
    const file = { bytes: await workbook(), fileName: 't.xlsx', modifiedAt, via: 'test' };
    await ingestWorkbook('relay', file);
    await ingestWorkbook('relay', file);
    statements.length = 0;

    const state = await getTimetable();
    expect('data' in state && state.data.sessions.length).toBe(4);
    expect(JSON.stringify(statements.map((s) => s.rows))).not.toContain('"merges"');

    const sheets = await getTimetableSheets();
    expect(sheets.map((s) => s.name)).toEqual(['Timetable']);
    expect(sheets[0].cells[1][1]?.text).toBe('D');
  });

  it('is read again from the stored workbook when the section changes', async () => {
    const { getTimetable, saveTimetableConfig } = await import('@/lib/timetable/service');
    await saveTimetableConfig({ section: 'D' });
    const state = await getTimetable();
    expect('data' in state && state.data.sessions.map((s) => s.text)).toEqual(['OM', 'TOD', 'OM', 'TOD']);
    await saveTimetableConfig({ section: 'E' });
    const back = await getTimetable();
    expect('data' in back && back.data.sessions.filter((s) => s.text === 'CF')).toHaveLength(2);
  });

  it('keeps the good copy and its workbook when a broken file arrives', async () => {
    const { getTimetable, ingestWorkbook } = await import('@/lib/timetable/service');
    await expect(ingestWorkbook('relay', { bytes: Buffer.from('nope'), fileName: 'bad', modifiedAt, via: 'test' })).rejects.toThrow();
    const state = await getTimetable();
    expect(state).toMatchObject({ status: 'ok', error: { code: 'parse' } });
    const saved = await queryOne<{ n: number }>(`SELECT length(value->>'raw')::int AS n FROM app_settings WHERE key = 'timetable.cache'`);
    expect(saved!.n).toBeGreaterThan(1000);
  });
});

describe('homework deadlines', () => {
  it('follow the timetable and are saved for when it is unavailable', async () => {
    const { createHomework, deleteHomework, homeworkForStudent } = await import('@/lib/homework/repo');
    await query(`INSERT INTO seating_plans (id, code, title, kind, layout, position) VALUES ('sm', 'SM', 'Strategy', 'class', '[]', 0), ('cf', 'CF', 'Finance', 'class', '[]', 1)`);
    const base = { title: 't', details: '', givenOn: todayISO(), dueMode: 'next_class' as const, dueDate: null, dueTime: null };
    const made = await createHomework([
      { ...base, subjectCode: 'SM', subjectTitle: 'Strategy' },
      { ...base, subjectCode: 'CF', subjectTitle: 'Finance' },
      { ...base, subjectCode: 'XX', subjectTitle: 'Unknown' },
    ]);
    const saved = () => query('SELECT subject_code AS code, due_date::text AS date, due_time AS time FROM homework ORDER BY subject_code');
    const right = [
      { code: 'CF', date: addDays(todayISO(), 1), time: '10:30' },
      { code: 'SM', date: addDays(todayISO(), 1), time: '09:00' },
      { code: 'XX', date: null, time: null },
    ];
    expect(await saved()).toEqual(right);
    await query(`UPDATE homework SET due_date = $1, due_time = '08:00'`, [addDays(todayISO(), 2)]);
    await homeworkForStudent(ROLLS[0]!);
    expect(await saved()).toEqual(right);
    for (const h of made) await deleteHomework(h.id);
    await query('DELETE FROM seating_plans');
  });
});

describe('group topics', () => {
  it('are set on the groups they name, whatever the case', async () => {
    const { deleteGroupSet, myGroups, saveGroupSet, setGroupTopics } = await import('@/lib/groups/repo');
    const { id } = await saveGroupSet({
      subject: 'CF',
      title: 'Groups',
      groups: [
        { name: 'Group 1', topic: null, rolls: [ROLLS[0]!] },
        { name: 'Group 2', topic: 'Old', rolls: [ROLLS[1]!, ROLLS[2]!] },
      ],
    });
    const topics = [
      { name: 'group 1', topic: 'Bonds' },
      { name: 'Group 9', topic: 'Nobody' },
    ];
    expect(await setGroupTopics('cf', 'groups', topics)).toEqual({ matched: 1 });
    expect((await myGroups(ROLLS[0]!))[0]).toMatchObject({ group: 'Group 1', topic: 'Bonds' });
    expect((await myGroups(ROLLS[1]!))[0]).toMatchObject({ topic: 'Old', members: [{ rollNo: ROLLS[1], me: true }, { rollNo: ROLLS[2], me: false }] });
    await deleteGroupSet(id);
  });
});

describe('key dates', () => {
  it('are saved together and listed by day, then time', async () => {
    const { addKeyDates, upcomingKeyDates } = await import('@/lib/key-dates');
    const day = addDays(todayISO(), 3);
    const base = { kind: 'exam' as const, onDate: day, details: '' };
    await addKeyDates([
      { ...base, subject: null, title: 'No time', atTime: null },
      { ...base, subject: 'CF', title: 'Later', atTime: '14:00' },
      { ...base, subject: 'SM', title: 'First', atTime: '10:00' },
    ]);
    expect((await upcomingKeyDates()).map((d) => [d.title, d.subject, d.onDate, d.atTime])).toEqual([
      ['First', 'SM', day, '10:00'],
      ['Later', 'CF', day, '14:00'],
      ['No time', null, day, null],
    ]);
  });
});

describe('exams in the timetable', () => {
  const upcoming = async (opts?: { exams: boolean }) => {
    const { upcomingSchedule } = await import('@/lib/schedule');
    return (await upcomingSchedule(7, opts)).days;
  };

  it('show on days without classes too, with the subject’s name and never the class seat', async () => {
    // Saved by the test above: SM at 10:00 and CF at 14:00 in three days, and one without a time or subject.
    await query(
      `INSERT INTO seating_plans (id, code, title, kind, layout, position, valid_to) VALUES ('sm', 'SM', 'Strategy', 'class', '[]', 0, $1), ('cf', 'CF', 'Finance', 'class', '[]', 1, NULL), ('cfx', 'CF', 'Finance exam', 'exam', '[]', 2, NULL)`,
      [addDays(todayISO(), 1)],
    );
    const days = await upcoming({ exams: true });
    expect(days.map((d) => d.date)).toEqual([1, 2, 3].map((n) => addDays(todayISO(), n)));
    expect(days[2]!.sessions.map((s) => [s.start, s.planTitle, s.planId, s.text, s.exam?.title])).toEqual([
      // The class plan has run out by then, but it still knows the name.
      ['10:00', 'Strategy', null, 'SM', 'First'],
      ['14:00', 'Finance exam', 'cfx', 'CF', 'Later'],
      [null, null, null, 'No time', 'No time'],
    ]);
  });

  it('are not taken for classes: the next class, homework deadlines and Echo stay as they were', async () => {
    const { classContext } = await import('@/lib/schedule');
    expect((await upcoming()).map((d) => d.date)).toEqual([1, 2].map((n) => addDays(todayISO(), n)));
    const ctx = await classContext([{ code: 'SM', title: 'Strategy', aliases: [] }]);
    expect(ctx!.sessions.every((s) => s.date! < addDays(todayISO(), 3))).toBe(true);
    await query('DELETE FROM seating_plans');
  });
});

describe('evening reminder', () => {
  it('reads every tick once and sends each student only what they have left', async () => {
    const { createHomework, setDone } = await import('@/lib/homework/repo');
    const { sendDueReminders } = await import('@/lib/notify');
    const tomorrow = addDays(todayISO(), 1);
    const base = { subjectCode: 'SM', subjectTitle: 'Strategy', details: '', givenOn: todayISO(), dueMode: 'date' as const, dueDate: tomorrow, dueTime: null };
    const [one, two] = await createHomework([
      { ...base, title: 'Read the case' },
      { ...base, title: 'Write the note' },
    ]);
    for (const roll of ROLLS) {
      await query(`INSERT INTO push_subscriptions (endpoint, roll_no, p256dh, auth) VALUES ($1, $2, 'k', 'a')`, [`https://fcm.googleapis.com/${roll}`, roll]);
    }
    await setDone(one!.id, ROLLS[1]!, true);
    await setDone(one!.id, ROLLS[2]!, true);
    await setDone(two!.id, ROLLS[2]!, true);
    statements.length = 0;

    const result = await sendDueReminders();
    expect(result).toMatchObject({ homework: 2, students: 2, push: { sent: 2, failed: 0, removed: 0 }, skipped: null });
    const bodyFor = (roll: string) => pushes.find((p) => p.endpoint.endsWith(roll))?.body;
    expect(bodyFor(ROLLS[0]!)).toContain('Read the case');
    expect(bodyFor(ROLLS[0]!)).toContain('Write the note');
    expect(bodyFor(ROLLS[1]!)).not.toContain('Read the case');
    expect(bodyFor(ROLLS[2]!)).toBeUndefined();
    expect(ran(/FROM homework_done/)).toBe(1);

    expect((await sendDueReminders()).skipped).toBe('already_sent');
  });

  it('sends students with the same list in one go', async () => {
    const { sendDueReminders } = await import('@/lib/notify');
    await query('DELETE FROM homework_done');
    statements.length = 0;
    expect((await sendDueReminders({ force: true })).students).toBe(3);
    expect(pushes).toHaveLength(3);
    expect(ran(/SELECT ps\.endpoint/)).toBe(1);
  });
});

describe('placement talks', () => {
  async function talk(id: string, rolls: string[], more: { replaces?: string; sent?: boolean } = {}) {
    await query(
      `INSERT INTO placement_events (id, company, title, on_date, at_time, notes, source_email_id, status, replaces_id, invite_sent_at, calendar_event_id)
       VALUES ($1, 'Co', $1, $2, '17:00', '', $1, 'approved', $3, $4, $5)`,
      [id, addDays(todayISO(), 5), more.replaces ?? null, more.sent ? new Date().toISOString() : null, more.sent ? `cal-${id}` : null],
    );
    for (const r of rolls) await query('INSERT INTO placement_attendees (event_id, roll_no) VALUES ($1, $2)', [id, r]);
  }

  it('hands out each invite with its own guests, in a fixed number of reads', async () => {
    const { inviteTasks } = await import('@/lib/placements/repo');
    await talk('a', [ROLLS[0]!, ROLLS[1]!]);
    await talk('b', [ROLLS[2]!]);
    await talk('old', [ROLLS[0]!], { sent: true });
    await talk('fix', [ROLLS[0]!, ROLLS[2]!], { replaces: 'old' });
    await talk('empty', []);
    statements.length = 0;
    const tasks = await inviteTasks(new Date());
    expect(statements.length).toBeLessThanOrEqual(5);
    expect(tasks.map((t) => [t.eventId, t.guests, t.updateCalendarEventId, t.replacesEventId]).sort()).toEqual([
      ['a', ['s0@example.com', 's1@example.com'], null, null],
      ['b', ['s2@example.com'], null, null],
      ['fix', ['s2@example.com'], 'cal-old', 'old'],
    ]);
    // Claimed for two hours; the one nobody could be emailed about is looked at again next time.
    expect(await inviteTasks(new Date())).toEqual([]);
    const claims = await query<{ id: string }>('SELECT id FROM placement_events WHERE invite_claimed_at IS NOT NULL ORDER BY id');
    expect(claims.map((c) => c.id)).toEqual(['a', 'b', 'fix']);
  });

  it('replaces the attendee list from pasted text', async () => {
    const { replaceAttendees } = await import('@/lib/placements/repo');
    await talk('p', [ROLLS[0]!]);
    await query(`UPDATE placement_events SET status = 'pending' WHERE id = 'p'`);
    expect(await replaceAttendees('p', `${ROLLS[1]} and ${ROLLS[2]}, 26PGDM999`)).toBe(2);
    const rows = await query<{ roll_no: string }>(`SELECT roll_no FROM placement_attendees WHERE event_id = 'p' ORDER BY roll_no`);
    expect(rows.map((r) => r.roll_no)).toEqual([ROLLS[1], ROLLS[2]]);
  });
});

describe('sign-in limits', () => {
  it('checks every budget in one read and reports the one that ran out', async () => {
    const { assertWithinBudget, recordFailure, reset } = await import('@/lib/rate-limit');
    const budgets = [
      { key: 't:short', limit: 5, windowSeconds: 60 },
      { key: 't:day', limit: 2, windowSeconds: 86_400 },
    ];
    await recordFailure(budgets);
    await assertWithinBudget(budgets, 'Stop.');
    await recordFailure(budgets);
    statements.length = 0;
    await expect(assertWithinBudget(budgets, 'Stop.')).rejects.toThrow(/Stop\. \(try again in ~24 h\)/);
    expect(statements).toHaveLength(1);
    await reset('t:short', 't:day');
    await assertWithinBudget(budgets, 'Stop.');
  });
});

describe('seating import', () => {
  const plan = (code: string, rolls: (string | null)[]) => ({
    sheetName: code,
    code,
    title: `${code} title`,
    rows: [{ label: 'Row 1', number: 1, seats: rolls.map((rollNo, i) => ({ seatNumber: i + 1, position: i + 1, rollNo, name: rollNo })) }],
    assigned: rolls.filter(Boolean).length,
    conflicts: code === 'CF' ? { [ROLLS[0]!]: 'Row 9 · Seat 9' } : ({} as Record<string, string>),
    warnings: [],
  });

  it('saves the seats, adds new students and keeps names the admin typed', async () => {
    const { importSeating, seatsForStudent, activePlanSummaries } = await import('@/lib/seating/repo');
    await query(`UPDATE students SET source = 'manual', name = 'Typed Name' WHERE roll_no = $1`, [ROLLS[1]]);
    const result = await importSeating(
      {
        plans: [plan('SM', [ROLLS[0]!, null, ROLLS[1]!]), plan('CF', [ROLLS[0]!, '26PGDM904'])],
        students: [
          { rollNo: ROLLS[0]!, name: 'New Name' },
          { rollNo: ROLLS[1]!, name: 'Sheet Name' },
          { rollNo: '26PGDM904', name: 'Fourth' },
          { rollNo: '26PGDM905', name: 'Not seated' },
        ],
        warnings: [],
      },
      { mode: 'replace', kind: 'class', validFrom: null, validTo: null, room: 'R1', sourceName: 'x.xlsx' },
    );
    expect(result).toMatchObject({ imported: 2, removed: 0, addedStudents: 1 });
    const names = await query<{ roll_no: string; name: string }>('SELECT roll_no, name FROM students ORDER BY roll_no');
    expect(names.map((n) => n.name)).toEqual(['New Name', 'Typed Name', 'Student 2', 'Fourth']);
    const seats = await seatsForStudent(ROLLS[0]!);
    expect(seats.map((s) => [s.plan.code, s.seat?.seatNumber, Boolean(s.seat?.note)])).toEqual([
      ['SM', 1, false],
      ['CF', 1, true],
    ]);
    expect(seats[0]!.plan.layout[0]!.seats.map((s) => s.vacant)).toEqual([false, true, false]);
    // Matching a class to its plan needs no room maps.
    expect((await activePlanSummaries())[0]).not.toHaveProperty('layout');
  });
});

describe('mock tests', () => {
  const question = (prompt: string, id?: string) => ({
    id,
    prompt,
    options: [
      { id: 'a', text: 'A' },
      { id: 'b', text: 'B' },
    ],
    correct: ['a'],
    multiple: false,
    points: 1.5,
    explanation: `why ${prompt}`,
  });

  it('keeps the ids of questions that stay, in the new order, and drops the rest', async () => {
    const { getQuestions, getQuiz, saveQuiz } = await import('@/lib/quizzes/repo');
    const { quizInputSchema } = await import('@/lib/quizzes/schema');
    const quiz = (questions: ReturnType<typeof question>[]) => quizInputSchema.parse({ title: 'Quiz', questions });
    const id = await saveQuiz(null, quiz([question('one'), question('two'), question('three')]));
    const before = await getQuestions(id);
    expect(before.map((q) => q.prompt)).toEqual(['one', 'two', 'three']);
    expect(before[0]).toMatchObject({ correct: ['a'], points: 1.5, multiple: false, explanation: 'why one', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }] });

    await saveQuiz(id, quiz([question('three!', before[2]!.id), question('new'), question('one', before[0]!.id)]));
    const after = await getQuestions(id);
    expect(after.map((q) => q.prompt)).toEqual(['three!', 'new', 'one']);
    expect([after[0]!.id, after[2]!.id]).toEqual([before[2]!.id, before[0]!.id]);
    await saveQuiz(id, quiz([]));
    expect((await getQuiz(id))!.questionCount).toBe(0);
  });
});

describe('a student leaving', () => {
  it('removes everything kept about them', async () => {
    const { deleteStudent } = await import('@/lib/students');
    await query(`INSERT INTO attendance (roll_no, subject_id, missed) VALUES ($1, 'SM', 2)`, [ROLLS[0]]);
    await deleteStudent(ROLLS[0]!);
    // Their seat stays on the plan: the college's sheet still lists it, and it is theirs again if they are re-added.
    for (const table of ['students', 'attendance', 'push_subscriptions', 'homework_done']) {
      expect(await query(`SELECT 1 FROM ${table} WHERE roll_no = $1`, [ROLLS[0]]), table).toEqual([]);
    }
  });
});

describe('starting up', () => {
  it('takes no lock when the database is already up to date', async () => {
    await db.close();
    (globalThis as { __sectionEDb?: unknown }).__sectionEDb = undefined;
    const locks = vi.spyOn(PGlite.prototype, 'transaction');
    expect(await queryOne('SELECT 1 AS ok')).toEqual({ ok: 1 });
    expect(locks).not.toHaveBeenCalled();
  }, 30_000);
});
