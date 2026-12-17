import Link from 'next/link';
import type { Metadata } from 'next';
import { getStudent } from '@/lib/session';
import { myHomework, myTalks } from '@/lib/alerts-data';
import { noticesFor } from '@/lib/announcements';
import { activePromotions } from '@/lib/extras';
import { pushConfigured } from '@/lib/push';
import { todayISO } from '@/lib/time';
import { ReminderToggle } from '@/components/ReminderToggle';
import { ReminderPrompt } from '@/components/ReminderPrompt';
import { Events } from './Events';
import { NeedsYou, type BoardItem } from './NeedsYou';
import { Notices } from './Notices';
import styles from './alerts.module.css';

export const metadata: Metadata = { title: 'Alerts' };
export const dynamic = 'force-dynamic';

export default async function AlertsPage() {
  const [student, posters] = await Promise.all([getStudent(), activePromotions()]);

  if (!student) {
    return (
      <div className={`container page ${styles.sections}`}>
        <header>
          <h1 className="page-title">Alerts</h1>
          <p className={styles.lede}>
            Homework and its deadlines, your placement talks and notices for Section E. Register with your roll number to see yours.
          </p>
          <Link href="/register?next=/alerts" className="btn btn--accent">
            Register to see them
          </Link>
        </header>
        {posters.length > 0 && <Events posters={posters} />}
      </div>
    );
  }

  const [homework, talks, notices] = await Promise.all([myHomework(student.rollNo), myTalks(student.rollNo), noticesFor(student.rollNo)]);
  const items: BoardItem[] = homework.map((h) => ({
    id: h.id,
    subjectCode: h.subjectCode,
    subjectTitle: h.subjectTitle,
    title: h.title,
    details: h.details,
    givenOn: h.givenOn,
    dueMode: h.dueMode,
    due: h.due,
    bucket: h.bucket,
    done: h.done,
  }));
  const configured = pushConfigured();

  return (
    <div className="container page">
      <header className={styles.head}>
        <h1 className="page-title">Alerts</h1>
        <p className={styles.lede}>What’s due, where you need to be, and what’s new in Section E.</p>
      </header>
      <NeedsYou today={todayISO()} items={items} talks={talks}>
        <Notices notices={notices} />
        {posters.length > 0 && <Events posters={posters} />}
        <ReminderToggle rollNo={student.rollNo} configured={configured} />
      </NeedsYou>
      <ReminderPrompt rollNo={student.rollNo} configured={configured} />
    </div>
  );
}
