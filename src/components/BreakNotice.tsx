import Link from 'next/link';
import { breakMoment, breakPhase } from '@/lib/term-break';
import { isAdmin } from '@/lib/session';
import { termBreak } from '@/lib/term-break-data';
import { BreakClock } from './BreakClock';
import styles from './Break.module.css';

/** On open pages: a strip telling the admin that students are seeing the break page, or a clock until it starts. */
export async function BreakNotice() {
  const b = await termBreak();
  const now = new Date();
  const phase = breakPhase(b, now);
  if (phase === 'scheduled') return <BreakClock inMs={Date.parse(b!.from) - now.getTime()} />;
  if (phase !== 'active' || !(await isAdmin())) return null;
  return (
    <p className={styles.strip} role="status">
      Only you can see this page. Students see the break page until {breakMoment(b!.until)}. <Link href="/admin/break">Change</Link>
    </p>
  );
}
