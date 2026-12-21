import type { Metadata } from 'next';
import { requireAdminPage } from '@/lib/admin-guard';
import { breakMoment, breakPhase, FIRST_BREAK } from '@/lib/term-break';
import { readTermBreak } from '@/lib/term-break-data';
import { toLocalInput } from '@/lib/time';
import { BreakForm } from './BreakForm';
import styles from '../../admin.module.css';

export const metadata: Metadata = { title: 'Term break · Admin' };
export const dynamic = 'force-dynamic';

export default async function AdminBreak() {
  await requireAdminPage();
  const saved = await readTermBreak();
  const b = saved ?? { ...FIRST_BREAK, on: false };
  const status = {
    off: 'Off. The site is open to students.',
    scheduled: `Scheduled. The site closes to students on ${breakMoment(b.from)} and comes back on ${breakMoment(b.until)}.`,
    active: `On now. Students see the break page until ${breakMoment(b.until)}.`,
    over: `Over. The site came back on ${breakMoment(b.until)}.`,
  }[breakPhase(b, new Date())];

  return (
    <div className={styles.stack}>
      <header className={styles.pageHead}>
        <div>
          <h1 className={styles.title}>Term break</h1>
          <p className={styles.lede}>
            Close the site to students while you set up the next term. It closes and comes back by itself at the times below. Admin stays open,
            and while you’re signed in here you still see every student page.
          </p>
        </div>
      </header>
      <BreakForm key={`${b.on}${b.from}${b.until}`} status={status} on={b.on} from={toLocalInput(b.from)} until={toLocalInput(b.until)} />
    </div>
  );
}
