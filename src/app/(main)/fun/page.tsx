import Link from 'next/link';
import type { Metadata } from 'next';
import { getStudent } from '@/lib/session';
import { FUN_LANES } from '@/lib/fun/model';
import { countLive, listLane, listMine } from '@/lib/fun/repo';
import { Composer } from './Composer';
import { PostCard } from './PostCard';
import { withoutRoll } from './card-post';
import { Teaser } from './Teaser';
import styles from './fun.module.css';

export const metadata: Metadata = { title: 'Fun corner' };
export const dynamic = 'force-dynamic';

const LANE_SIZE = 10;

export default async function FunPage() {
  const student = await getStudent();
  if (!student) return <Teaser next="/fun" />;

  const [lanes, mine] = await Promise.all([
    Promise.all(FUN_LANES.map(async (l) => ({ ...l, posts: await listLane(l.id, student.rollNo, { limit: LANE_SIZE }), total: await countLive(l.id) }))),
    listMine(student.rollNo),
  ]);

  return (
    <div className="container page">
      <header className={styles.head}>
        <p className="eyebrow">For Section E</p>
        <h1 className="page-title">Fun corner</h1>
        <p className={styles.lede}>Memes about class, anything else that’s funny, and stickers for the WhatsApp groups. Posts go live once the admin approves them.</p>
      </header>

      <Composer />

      {mine.length > 0 && (
        <section className={styles.mine} aria-labelledby="fun-mine">
          <h2 id="fun-mine" className={styles.laneTitle}>
            Your posts
          </h2>
          <ul className={styles.mineList}>
            {mine.map((p) => (
              <li key={p.id} data-testid="fun-mine-item">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.status === 'pending' ? <img src={`/api/fun/${p.id}/image`} alt="" /> : <span className={styles.declinedThumb} aria-hidden />}
                <span>
                  {p.caption ?? 'Untitled'} · <strong>{p.status === 'pending' ? 'Waiting for approval' : 'Not approved'}</strong>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {lanes.map((l) => (
        <section key={l.id} className={styles.lane} aria-labelledby={`lane-${l.id}`} data-testid={`lane-${l.id}`}>
          <div className={styles.laneHead}>
            <h2 id={`lane-${l.id}`} className={styles.laneTitle}>
              {l.label} <span className="count tabular">({l.total})</span>
            </h2>
            {l.total > 0 && (
              <Link href={`/fun/${l.id}`} className={styles.seeAll}>
                See all →
              </Link>
            )}
          </div>
          {l.posts.length === 0 ? (
            <p className={styles.empty}>Nothing here yet. Be the first to post one!</p>
          ) : (
            <ul className={styles.row}>
              {l.posts.map((p) => (
                <li key={p.id}>
                  <PostCard post={withoutRoll(p)} own={p.rollNo === student.rollNo} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
