'use client';

import { useRouter } from 'next/navigation';
import { startTransition, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/client-api';
import type { DueBucket, DueMode, ResolvedDue } from '@/lib/homework/due';
import { dueSentence } from '@/lib/homework/messages';
import { addDays, formatDay } from '@/lib/time';
import { needGroups, talkWhen, type Need } from '@/lib/alerts';
import type { PlacementLike } from '@/lib/coming-up';
import { Linkified } from './Linkified';
import styles from './alerts.module.css';

export interface BoardItem {
  id: string;
  subjectCode: string;
  subjectTitle: string;
  title: string;
  details: string;
  givenOn: string;
  dueMode: DueMode;
  due: ResolvedDue;
  bucket: DueBucket;
  done: boolean;
}

interface Props {
  today: string;
  items: BoardItem[];
  /** This student's placement talks that haven't started. */
  talks: PlacementLike[];
  /** The page's other sections, shown between what's ahead and past homework. */
  children?: ReactNode;
}

const PAST_DAYS = 14;
const pad = (n: number) => String(n).padStart(2, '0');

function daysBetween(from: string, to: string): number {
  const utc = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y!, m! - 1, d!);
  };
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

/** Homework and placement talks by day, nearest first. Homework can be ticked off. */
export function NeedsYou({ today, items, talks, children }: Props) {
  const router = useRouter();
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Order is decided once per visit, so ticking an item never makes the list jump under a finger.
  const [orderDone] = useState(() => new Map(items.map((i) => [i.id, i.done])));
  const chains = useRef(new Map<string, Promise<unknown>>());
  const latest = useRef(new Map<string, number>());
  const confirmed = useRef(new Map<string, boolean>());
  const refreshTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(refreshTimer.current), []);

  const isDone = (i: BoardItem) => overrides[i.id] ?? i.done;
  const wasDone = (i: BoardItem) => orderDone.get(i.id) ?? i.done;

  function scheduleRefresh() {
    clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => startTransition(() => router.refresh()), 1200);
  }

  function toggle(item: BoardItem, next: boolean) {
    const id = item.id;
    const seq = (latest.current.get(id) ?? 0) + 1;
    latest.current.set(id, seq);
    setOverrides((o) => ({ ...o, [id]: next }));
    setSaving((s) => ({ ...s, [id]: true }));
    setErrors(({ [id]: _cleared, ...rest }) => rest);

    // One request at a time per item, so a quick tick-untick reaches the server in order.
    const run = (chains.current.get(id) ?? Promise.resolve()).then(() =>
      api<{ done: boolean }>(`/api/homework/${encodeURIComponent(id)}/done`, { done: next }),
    );
    chains.current.set(id, run);
    void run.then((res) => {
      if (res.ok) confirmed.current.set(id, next);
      if (latest.current.get(id) !== seq) return;
      setSaving(({ [id]: _settled, ...rest }) => rest);
      if (res.ok) return scheduleRefresh();
      setOverrides((o) => ({ ...o, [id]: confirmed.current.get(id) ?? item.done }));
      setErrors((e) => ({ ...e, [id]: `Not saved. ${res.error}` }));
      if (res.status === 404) scheduleRefresh();
    });
  }

  const tomorrow = addDays(today, 1);
  const pastFrom = addDays(today, -PAST_DAYS);
  const groups = needGroups(items, talks, wasDone);
  const past = items
    .filter((i) => i.bucket === 'past' && i.due.date && i.due.date >= pastFrom)
    .sort((a, b) => Number(wasDone(a)) - Number(wasDone(b)) || b.due.date!.localeCompare(a.due.date!) || a.subjectCode.localeCompare(b.subjectCode));

  const left = (needs: Need<BoardItem>[]) => needs.filter((n) => n.type === 'talk' || !isDone(n.item)).length;
  const total = groups.reduce((n, g) => n + left(g.needs), 0);

  const homework = (item: BoardItem, Title: 'h3' | 'h4') => (
    <Item
      key={item.id}
      item={item}
      today={today}
      done={isDone(item)}
      saving={Boolean(saving[item.id])}
      error={errors[item.id] ?? null}
      Title={Title}
      onToggle={toggle}
    />
  );
  const list = (needs: Need<BoardItem>[]) => (
    <ul className={styles.list}>
      {needs.map((n) => (n.type === 'talk' ? <Talk key={`talk-${n.item.id}`} talk={n.item} today={today} /> : homework(n.item, 'h4')))}
    </ul>
  );

  return (
    <div className={styles.sections}>
      <section aria-labelledby="needs-title">
        <h2 id="needs-title" className={styles.groupTitle}>
          Needs you
          <span className="count">
            <span aria-hidden>({pad(total)})</span>
            <span className="sr-only">
              {total} {total === 1 ? 'thing' : 'things'} to do
            </span>
          </span>
        </h2>
        {groups.length === 0 && (
          <p className={styles.nothing}>Nothing right now. Homework and your placement talks show here, sorted by date.</p>
        )}
        {groups.map(({ date, needs }) => {
          if (date === tomorrow) {
            return (
              <section key={date} className={styles.tomorrow} aria-labelledby="needs-tomorrow">
                <div className={styles.tomorrowHead}>
                  <h3 id="needs-tomorrow" className={styles.tomorrowTitle}>
                    Tomorrow
                  </h3>
                  <p className={styles.tomorrowLabel}>{left(needs) > 0 ? formatDay(tomorrow) : `${formatDay(tomorrow)}. All done.`}</p>
                </div>
                {list(needs)}
              </section>
            );
          }
          const id = `needs-${date ?? 'undated'}`;
          return (
            <section key={id} className={date === today ? styles.urgent : undefined} aria-labelledby={id}>
              <h3 id={id} className={styles.dateHead}>
                {date === null ? 'Next class, date not known yet' : date === today ? 'Today' : formatDay(date)}
                {date !== null && <span className={styles.dateRel}>{date === today ? formatDay(date) : `in ${daysBetween(today, date)} days`}</span>}
              </h3>
              {list(needs)}
            </section>
          );
        })}
      </section>

      {children}

      {past.length > 0 && (
        <details className={styles.past} data-testid="past-homework">
          <summary>
            <span className={styles.pastTitle}>
              Past homework
              <span className="count">({pad(past.length)})</span>
            </span>
            <span className={styles.pastMeta}>
              Last {PAST_DAYS} days
              <span className={styles.chev} aria-hidden>
                <svg viewBox="0 0 12 12" fill="none">
                  <path d="M6 1.5v9M1.5 6h9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
              </span>
            </span>
          </summary>
          <ul className={styles.list}>{past.map((i) => homework(i, 'h3'))}</ul>
        </details>
      )}
    </div>
  );
}

function Talk({ talk, today }: { talk: PlacementLike; today: string }) {
  return (
    <li className={styles.item} data-testid="talk">
      <span className={styles.talkMark} aria-hidden>
        <svg viewBox="0 0 24 24" fill="none">
          <path
            d="M4 8h16v11H4zM9 8V5h6v3M4 13h16"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <div className={styles.main}>
        <p className={styles.subject}>
          <span className={styles.code}>Placement talk</span>
        </p>
        <h4 className={styles.title}>{talk.title}</h4>
        {talk.notes && <p className={styles.details}>{talk.notes}</p>}
      </div>
      <div className={styles.side}>
        <p className={styles.due}>{talkWhen(talk, today).replace(/^t/, 'T')}</p>
        <p className={styles.given}>You’re on the attendee list</p>
      </div>
    </li>
  );
}

function Item({
  item,
  today,
  done,
  saving,
  error,
  Title,
  onToggle,
}: {
  item: BoardItem;
  today: string;
  done: boolean;
  saving: boolean;
  error: string | null;
  Title: 'h3' | 'h4';
  onToggle: (item: BoardItem, next: boolean) => void;
}) {
  const errorId = `hw-err-${item.id}`;
  return (
    <li className={styles.item} data-done={done || undefined} aria-busy={saving || undefined}>
      <label className={styles.tick}>
        <input
          type="checkbox"
          className={styles.tickInput}
          checked={done}
          onChange={(e) => onToggle(item, e.target.checked)}
          aria-describedby={error ? errorId : undefined}
        />
        <span className={styles.tickMark} aria-hidden>
          <svg viewBox="0 0 24 24" fill="none">
            <path d="M6 12.5l4 4 8-9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className={styles.tickWord} aria-hidden>
          Done
        </span>
        <span className="sr-only">
          Done: {item.subjectCode} — {item.title}
        </span>
      </label>

      <div className={styles.main}>
        <p className={styles.subject}>
          <span className={styles.code}>{item.subjectCode}</span>
          {item.subjectTitle && item.subjectTitle !== item.subjectCode && <span className={styles.subjectTitle}>{item.subjectTitle}</span>}
        </p>
        <Title className={styles.title}>{item.title}</Title>
        {item.details.trim() && (
          <p className={styles.details}>
            <Linkified text={item.details.trim()} className={styles.link} />
          </p>
        )}
        {error && (
          <p id={errorId} className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>

      <div className={styles.side}>
        <p className={styles.due}>{dueSentence(item, today)}</p>
        {item.due.source === 'snapshot' && <p className={styles.hint}>Based on the last known timetable</p>}
        <p className={styles.given}>Given {formatDay(item.givenOn)}</p>
      </div>
    </li>
  );
}
