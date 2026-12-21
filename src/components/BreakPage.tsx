import { breakMoment, type TermBreak } from '@/lib/term-break';
import { BreakClock } from './BreakClock';
import { Hourglass } from './Engravings';
import styles from './Break.module.css';

/** What students see on every page during the break between terms. */
export function BreakPage({ info, now, preview = false }: { info: TermBreak; now: number; preview?: boolean }) {
  return (
    <main id="main" className={styles.page}>
      {!preview && <BreakClock inMs={Date.parse(info.until) - now} closed />}
      <Hourglass className={styles.art} title="An hourglass" />
      <h1 className={styles.title}>Getting ready for the new term</h1>
      <p className={styles.back}>
        Back on <strong>{breakMoment(info.until)}</strong>
      </p>
      <p className={styles.note}>
        Next term’s seats, timetable and study material are going in. Your PIN and notification settings stay as they are, and reminders are
        paused until then.
      </p>
    </main>
  );
}
