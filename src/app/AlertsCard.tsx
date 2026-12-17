import Link from 'next/link';
import { cardLines, type AlertLine } from '@/lib/alerts';
import { myHomework, myTalks } from '@/lib/alerts-data';
import { noticesFor } from '@/lib/announcements';
import { activePromotions } from '@/lib/extras';
import { todayISO } from '@/lib/time';
import styles from './AlertsCard.module.css';

const href = (line: AlertLine) => (line.key.startsWith('event-') ? `/alerts#poster-${line.key.slice('event-'.length)}` : '/alerts');

/**
 * The top of the home page: what this student should know right now, each line opening Alerts.
 * Visitors see events only. Nothing to show (or a failed load) renders nothing.
 */
export async function AlertsCard({ rollNo }: { rollNo: string | null }) {
  const [homework, talks, notices, events] = await Promise.all([
    rollNo ? myHomework(rollNo).catch(() => []) : [],
    rollNo ? myTalks(rollNo).catch(() => []) : [],
    rollNo ? noticesFor(rollNo).catch(() => []) : [],
    activePromotions(),
  ]);
  const { lines, more } = cardLines({ homework, talks, notices, events }, todayISO());
  if (!lines.length) return null;

  return (
    <section className={styles.card} aria-labelledby="alerts-card-title" data-testid="alerts-card">
      <div className={styles.head}>
        <h2 id="alerts-card-title" className={styles.title}>
          Alerts
        </h2>
        <Link href="/alerts" className="arrow-link">
          {more ? `See all ${lines.length + more}` : 'Open Alerts'}
        </Link>
      </div>
      <ul className={styles.list}>
        {lines.map((l) => (
          <li key={l.key}>
            <Link href={href(l)} className={styles.line}>
              <span className={styles.label}>{l.label}</span>
              <span className={styles.text}>
                {l.title}
                {l.meta && <span className={styles.meta}>{l.meta}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
