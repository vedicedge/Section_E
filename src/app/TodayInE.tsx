import Link from 'next/link';
import { SessionList, type SessionView } from '@/components/SessionList';
import { upcomingSchedule, nextSession } from '@/lib/schedule';
import { seatsForStudent } from '@/lib/seating/repo';
import { getTimetableConfig, membersOnly } from '@/lib/timetable/service';
import { addDays, formatDay, minutesNow, todayISO, toMinutes } from '@/lib/time';
import { displayDayIndex } from '@/lib/today-day';
import styles from './TodayInE.module.css';

interface Props {
  student: { rollNo: string; name: string } | null;
}

/** Anonymous visitor while the timetable comes from the restricted sheet (relay or upload). */
function MembersOnly() {
  return (
    <>
      <div className={styles.head}>
        <div>
          <p className="eyebrow">From the official timetable</p>
          <h2 id="today-title" className={styles.title}>
            Today <em>in</em> E
          </h2>
        </div>
      </div>
      <p className={styles.empty}>
        The timetable is shared with Section E only.{' '}
        <Link href="/register?next=/" className="link">
          Register
        </Link>{' '}
        with your roll number to see today’s classes and your seat for each.
      </p>
    </>
  );
}

/**
 * The landing page's "Today in E" band: the live schedule, with a registered student's seats.
 * Shown only while the timetable is on.
 */
export async function TodayInE({ student }: Props) {
  if (!student && membersOnly((await getTimetableConfig()).mode)) return <MembersOnly />;

  const [{ state, days }, seats] = await Promise.all([
    upcomingSchedule(7),
    student ? seatsForStudent(student.rollNo) : Promise.resolve([]),
  ]);
  const seatByPlan = new Map(seats.filter((s) => s.seat).map((s) => [s.plan.id, s.seat!]));
  const today = todayISO();
  // Once today's last class is over, show the next day with classes instead of an empty-feeling today.
  const first = days[displayDayIndex(days, today, minutesNow())];
  const next = nextSession(days);

  const header = (
    <div className={styles.head}>
      <div>
        <p className="eyebrow">From the live timetable</p>
        <h2 id="today-title" className={styles.title}>
          {first && first.date === today ? (
            <>
              Today <em>in</em> E
            </>
          ) : first && first.date === addDays(today, 1) ? (
            <>
              Tomorrow <em>in</em> E
            </>
          ) : (
            <>
              Next <em>in</em> E
            </>
          )}
        </h2>
      </div>
      <Link href="/timetable" className="arrow-link">
        Full timetable <span aria-hidden>›</span>
      </Link>
    </div>
  );

  let schedule: React.ReactNode;
  if (state.status !== 'ok' && state.status !== 'stale') {
    const message =
      state.status === 'error'
        ? `We couldn’t reach the official timetable just now. ${state.error.message}`
        : state.status === 'pending'
          ? 'The timetable source is set up — the first copy will appear here shortly.'
          : 'The live timetable has not been connected yet — the admin can link it from the dashboard.';
    schedule = <p className={styles.empty}>{message}</p>;
  } else if (!first) {
    const message = state.data.detection.ok
      ? 'No classes on the timetable for the next seven days.'
      : 'The official timetable is live — open it to see this week’s schedule.';
    schedule = <p className={styles.empty}>{message}</p>;
  } else {
    const now = minutesNow();
    const sessions: SessionView[] = first.sessions.map((s) => ({
      ...s,
      seat: s.planId ? (seatByPlan.get(s.planId) ?? null) : null,
      isNow: first.date === today && (toMinutes(s.start) ?? Infinity) <= now && now < (toMinutes(s.end) ?? -1),
    }));
    schedule = (
      <>
        <p className={styles.date}>
          {formatDay(first.date, true)}
          {next && next.date === first.date && next.session.start && (
            <span className={styles.next}>
              {' '}
              · Next up: {next.session.planTitle ?? next.session.subject ?? next.session.text}
            </span>
          )}
          {state.status === 'stale' && (
            <span className="pill pill--warn" style={{ marginLeft: 12 }}>
              Showing last saved copy
            </span>
          )}
        </p>
        <SessionList sessions={sessions} showSeats={Boolean(student)} />
        {!student && (
          <p className={styles.hint}>
            <Link href="/register" className="link">
              Register
            </Link>{' '}
            to see your seat next to every class.
          </p>
        )}
      </>
    );
  }

  return (
    <>
      {header}
      {schedule}
    </>
  );
}

export function TodaySkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading today’s classes">
      <div className={styles.head}>
        <div>
          <p className="eyebrow">From the live timetable</p>
          <h2 id="today-title" className={styles.title}>
            Today <em>in</em> E
          </h2>
        </div>
      </div>
      <div style={{ display: 'grid', gap: 14, marginTop: 28 }}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton" style={{ height: 64 }} />
        ))}
      </div>
    </div>
  );
}
