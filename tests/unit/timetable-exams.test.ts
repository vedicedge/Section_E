import { describe, expect, it } from 'vitest';
import type { KeyDate } from '@/lib/coming-up';
import { withExams } from '@/lib/timetable/exams';
import { parseTimetable } from '@/lib/timetable/parse';
import { grid } from './helpers';

const SUBJECTS = [
  { code: 'CF', title: 'Corporate Finance', aliases: [] },
  { code: 'SM', title: 'Strategic Management', aliases: [] },
  { code: 'TOD', title: 'Team and Organizational Dynamics', aliases: [] },
];
const LENT = 'Booked for PGDM HR full day';

const exam = (subject: string | null, onDate: string, atTime: string | null, over: Partial<KeyDate> = {}): KeyDate => ({
  id: `${subject}-${onDate}`,
  kind: 'exam',
  subject,
  title: 'End-term exam',
  onDate,
  atTime,
  details: '',
  ...over,
});

/** Section E's sessions from a sheet laid out like the official one, given Section E's own cells for each day. */
function sheet(days: Record<string, string[]>) {
  const rows = [
    ['Date', 'Days', 'Sec', 'Venue', 'Session - 1', 'Session - 2', 'Session - 3', 'Lunch Break', 'Session - 4', 'Extra Session'],
    ['', '', '', '', '9:00 - 10:30', '10:45 - 12:15', '12:30 - 2:00', '2:00 - 3:00 p.m.', '3:00 - 4:30', '4.45-6.15'],
  ];
  for (const [date, cells] of Object.entries(days)) {
    rows.push([`@date:${date}`, '', 'A', 'Nestle', 'End Term Examination'], ['', '', 'B', 'ITC'], ['', '', 'E', 'Colosseum', ...cells]);
  }
  return parseTimetable([grid('Term II', rows)], { section: 'E', today: '2026-12-25' }).sessions;
}

describe('withExams', () => {
  it('puts each saved exam on its day, at its time, without making up when it ends', () => {
    const rows = withExams(
      sheet({ '2026-12-23': ['SM\n(Prof. E Paul)'], '2026-12-28': [] }),
      [exam('TOD', '2026-12-28', '14:00'), exam('CF', '2026-12-28', '10:00'), exam('DMA', '2026-12-27', '14:30')],
      SUBJECTS,
    );
    expect(rows.map((r) => [r.date, r.day, r.start, r.end, r.subject, r.status, r.exam?.title])).toEqual([
      ['2026-12-23', 'Wed', '09:00', '10:30', 'SM', 'scheduled', undefined],
      ['2026-12-27', 'Sun', '14:30', null, 'DMA', 'exam', 'End-term exam'],
      ['2026-12-28', 'Mon', '10:00', null, 'CF', 'exam', 'End-term exam'],
      ['2026-12-28', 'Mon', '14:00', null, 'TOD', 'exam', 'End-term exam'],
    ]);
  });

  it('drops the notes the sheet has in place of the exams, on exam days only', () => {
    const rows = withExams(
      sheet({ '2026-12-28': [LENT, 'Booked for PGDM I talk'], '2026-12-29': ['End Term Examination', 'SM\n(Prof. E Paul)'], '2026-12-30': [LENT, 'End Term Examination'] }),
      [exam('CF', '2026-12-28', '10:00'), exam('OM', '2026-12-29', '10:00')],
      SUBJECTS,
    );
    expect(rows.map((r) => [r.date, r.exam ? `${r.subject} exam` : r.text.split('\n')[0]])).toEqual([
      ['2026-12-28', 'CF exam'],
      // First years: that is this batch, not another programme.
      ['2026-12-28', 'Booked for PGDM I talk'],
      ['2026-12-29', 'OM exam'],
      ['2026-12-29', 'SM'],
      ['2026-12-30', LENT],
      ['2026-12-30', 'End Term Examination'],
    ]);
  });

  it('shows an exam once when the sheet lists it too, and keeps what the sheet adds', () => {
    const rows = withExams(
      sheet({
        '2026-12-28': ['Corporate Finance End Term Exam\nVenue: Lab 1\n10.00-1.00', 'CF Quiz 3'],
        '2026-12-29': ['OM End Term Exam'],
        '2026-12-30': ['SM End Term Exam'],
      }),
      [exam('CF', '2026-12-28', '10:00'), exam('OM', '2026-12-29', '10:00'), exam('SM', '2026-12-30', null)],
      SUBJECTS,
    );
    expect(rows.map((r) => [r.date, r.start, r.end, r.room, r.exam?.title ?? r.text])).toEqual([
      ['2026-12-28', '10:00', '13:00', 'Lab 1', 'End-term exam'],
      ['2026-12-28', '10:45', '12:15', 'Colosseum', 'CF Quiz 3'],
      // The sheet's slot starts at another time, so its end says nothing about this exam.
      ['2026-12-29', '10:00', null, 'Colosseum', 'End-term exam'],
      // Saved without a time: the sheet's is all there is.
      ['2026-12-30', '09:00', '10:30', 'Colosseum', 'End-term exam'],
    ]);
    // The official sheet still outlines the cell the exam is in.
    expect([rows[0]!.sheet, rows[0]!.cell]).toEqual(['Term II', 'E5']);
  });

  it('shows both when the sheet has the exam at another time, so that a change is never hidden', () => {
    const rows = withExams(
      sheet({
        '2026-12-28': ['CF End Term Exam\n11.30-1.30'],
        // Moved to the afternoon session.
        '2026-12-29': ['', '', '', '', 'OM End Term Exam'],
        // One exam over two sessions, the first of them at the saved time.
        '2026-12-30': ['SM End Term Exam', 'SM End Term Exam'],
      }),
      [exam('CF', '2026-12-28', '10:00'), exam('OM', '2026-12-29', '10:00'), exam('SM', '2026-12-30', '10:00')],
      SUBJECTS,
    );
    expect(rows.map((r) => [r.date, r.start, r.exam ? 'saved' : 'sheet'])).toEqual([
      ['2026-12-28', '10:00', 'saved'],
      ['2026-12-28', '11:30', 'sheet'],
      ['2026-12-29', '10:00', 'saved'],
      ['2026-12-29', '15:00', 'sheet'],
      ['2026-12-30', '10:00', 'saved'],
    ]);
  });

  it('puts an exam without a time last, names one without a subject by its title, and keeps its details', () => {
    const rows = withExams(
      sheet({ '2026-12-23': ['SM'] }),
      [exam(null, '2026-12-23', null, { title: 'Viva', details: 'Room 204. Bring your report.' }), exam('CF', '2026-12-23', '14:00')],
      SUBJECTS,
    );
    expect(rows.map((r) => [r.start, r.subject, r.text, r.exam])).toEqual([
      ['09:00', 'SM', 'SM', undefined],
      ['14:00', 'CF', 'CF', { title: 'End-term exam', details: '' }],
      [null, null, 'Viva', { title: 'Viva', details: 'Room 204. Bring your report.' }],
    ]);
  });

  it('adds only exams, and none from before the sheet begins', () => {
    const classes = sheet({ '2027-01-04': ['SM'] });
    expect(classes).toHaveLength(1);
    const dates = [exam('CF', '2026-12-28', '10:00'), exam('SM', '2027-01-05', '10:00', { kind: 'quiz' }), exam('SM', '2027-01-06', null, { kind: 'event' })];
    expect(withExams(classes, dates, SUBJECTS)).toEqual(classes);
  });

  it('leaves a weekly timetable alone: it has no dates to put an exam on', () => {
    const weekly = parseTimetable([grid('Week', [['Time', 'Monday', 'Tuesday'], ['09:00-10:15', 'CF', 'SM'], ['10:30-11:45', 'OM', '']])], { section: 'E', today: '2026-12-25' }).sessions;
    expect(weekly).toHaveLength(3);
    expect(withExams(weekly, [exam('CF', '2026-12-28', '10:00')], SUBJECTS)).toEqual(weekly);
  });
});
