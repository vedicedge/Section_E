import type { PlacementLike } from './coming-up';
import type { DueBucket, ResolvedDue } from './homework/due';
import { dueLabel } from './homework/messages';
import { addDays, formatClock, formatDay } from './time';

/** What the Alerts page and the home page's Alerts card show. Pure: no network, no database. */

export interface AlertHomework {
  id: string;
  subjectCode: string;
  title: string;
  due: ResolvedDue;
  bucket: DueBucket;
  done: boolean;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  link: string | null;
  createdAt: string;
  seen: boolean;
}

/** "today, 7:00 pm · Auditorium" */
export function talkWhen(t: Pick<PlacementLike, 'date' | 'time' | 'venue'>, today: string): string {
  const day = t.date === today ? 'today' : t.date === addDays(today, 1) ? 'tomorrow' : formatDay(t.date);
  return [`${day}, ${formatClock(t.time)}`, t.venue?.trim() || null].filter(Boolean).join(' · ');
}

export type Need<H> = { type: 'homework'; date: string | null; item: H } | { type: 'talk'; date: string; item: PlacementLike };

export interface NeedGroup<H> {
  /** null = homework due at a next class the timetable doesn't show yet. */
  date: string | null;
  needs: Need<H>[];
}

/** Homework and talks from today on, one group per day, soonest first; undated homework last. */
export function needGroups<H extends AlertHomework>(homework: H[], talks: PlacementLike[], isLast: (h: H) => boolean = (h) => h.done): NeedGroup<H>[] {
  const needs: Need<H>[] = [
    ...homework.filter((h) => h.bucket !== 'past').map((item): Need<H> => ({ type: 'homework', date: item.due.date, item })),
    ...talks.map((item): Need<H> => ({ type: 'talk', date: item.date, item })),
  ];
  const time = (n: Need<H>) => (n.type === 'talk' ? n.item.time : (n.item.due.time ?? '99:99'));
  const last = (n: Need<H>) => Number(n.type === 'homework' && isLast(n.item));
  needs.sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || last(a) - last(b) || time(a).localeCompare(time(b)));
  const groups: NeedGroup<H>[] = [];
  for (const need of needs) {
    const group = groups.at(-1);
    if (group && group.date === need.date) group.needs.push(need);
    else groups.push({ date: need.date, needs: [need] });
  }
  return groups;
}

export interface AlertLine {
  key: string;
  label: 'Homework' | 'Placement talk' | 'Notice' | 'Event';
  title: string;
  meta: string | null;
}

/**
 * The home card: homework due by tomorrow, unread notices, every talk ahead, then events.
 * Later homework is left to "Coming up". `more` is how many lines didn't fit.
 */
export function cardLines(
  input: { homework: AlertHomework[]; talks: PlacementLike[]; notices: Notice[]; events: { id: string; title: string; endsOn: string }[] },
  today: string,
  limit = 4,
): { lines: AlertLine[]; more: number } {
  const tomorrow = addDays(today, 1);
  const lines: AlertLine[] = [];
  const later: AlertLine[] = [];
  for (const group of needGroups(input.homework.filter((h) => !h.done), input.talks)) {
    for (const n of group.needs) {
      const soon = n.date !== null && n.date <= tomorrow;
      if (n.type === 'talk') {
        (soon ? lines : later).push({ key: `talk-${n.item.id}`, label: 'Placement talk', title: n.item.title, meta: talkWhen(n.item, today) });
      } else if (soon) {
        lines.push({ key: `hw-${n.item.id}`, label: 'Homework', title: `${n.item.subjectCode}: ${n.item.title}`, meta: `due ${dueLabel(n.item.due, today, { withTime: true })}` });
      }
    }
  }
  for (const n of input.notices) if (!n.seen) lines.push({ key: `notice-${n.id}`, label: 'Notice', title: n.title, meta: null });
  lines.push(...later);
  for (const e of input.events) lines.push({ key: `event-${e.id}`, label: 'Event', title: e.title, meta: `until ${formatDay(e.endsOn)}` });
  return { lines: lines.slice(0, limit), more: Math.max(0, lines.length - limit) };
}
