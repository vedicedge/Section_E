import 'server-only';
import { cache } from 'react';
import { unseenNoticeCount } from './announcements';
import { homeworkForStudent, pendingDueCount } from './homework/repo';
import { startInstant } from './placements/reminders';
import { placementsFor } from './placements/repo';
import { addDays, todayISO } from './time';

/** One student's alerts. Cached per request: the home page's card and "Coming up" both ask. */

export const myHomework = cache(homeworkForStudent);

/** The placement talks this student is on the list for that haven't started yet. */
export const myTalks = cache(async (rollNo: string) => {
  const now = Date.now();
  return (await placementsFor(rollNo, todayISO())).filter((p) => startInstant(p.date, p.time).getTime() > now);
});

/** The menu's count: unticked homework due today or tomorrow, plus unread notices. */
export async function alertCount(rollNo: string): Promise<number> {
  const today = todayISO();
  const [due, unread] = await Promise.all([pendingDueCount(rollNo, today, addDays(today, 1)), unseenNoticeCount(rollNo, today)]);
  return due + unread;
}
