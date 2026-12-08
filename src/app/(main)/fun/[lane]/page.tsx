import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getStudent } from '@/lib/session';
import { FUN_LANES, isFunLane } from '@/lib/fun/model';
import { countLive, listLane } from '@/lib/fun/repo';
import { PostCard } from '../PostCard';
import { withoutRoll } from '../card-post';
import { Teaser } from '../Teaser';
import styles from '../fun.module.css';

export const dynamic = 'force-dynamic';
const PAGE = 24;

type Props = { params: Promise<{ lane: string }>; searchParams: Promise<{ sort?: string; page?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = (await params).lane;
  const lane = FUN_LANES.find((l) => l.id === id);
  return { title: lane ? `${lane.label} · Fun corner` : 'Fun corner' };
}

/** "See all" for one lane: the full grid, newest or top this week, 24 at a time. */
export default async function FunLanePage({ params, searchParams }: Props) {
  const laneId = (await params).lane;
  if (!isFunLane(laneId)) notFound();
  const lane = FUN_LANES.find((l) => l.id === laneId)!;
  const student = await getStudent();
  if (!student) return <Teaser next={`/fun/${laneId}`} />;

  const sp = await searchParams;
  const sort = sp.sort === 'top' ? 'top' : 'new';
  const page = Math.max(1, Math.min(500, Number.parseInt(sp.page ?? '1', 10) || 1));
  const [posts, total] = await Promise.all([listLane(laneId, student.rollNo, { sort, limit: PAGE, offset: (page - 1) * PAGE }), countLive(laneId)]);
  const href = (s: string, p = 1) => `/fun/${laneId}?sort=${s}${p > 1 ? `&page=${p}` : ''}`;

  return (
    <div className="container page">
      <header className={styles.head}>
        <p className="eyebrow">
          <Link href="/fun">Fun corner</Link>
        </p>
        <h1 className="page-title">{lane.label}</h1>
        <p className={styles.lede}>{lane.blurb}.</p>
      </header>
      <nav className={styles.sorts} aria-label="Sort">
        <Link href={href('new')} className={styles.sort} aria-current={sort === 'new' ? 'page' : undefined}>
          New
        </Link>
        <Link href={href('top')} className={styles.sort} aria-current={sort === 'top' ? 'page' : undefined}>
          Top this week
        </Link>
      </nav>
      {posts.length === 0 ? (
        <p className={styles.empty}>Nothing here yet.</p>
      ) : (
        <ul className={styles.grid}>
          {posts.map((p) => (
            <li key={p.id}>
              <PostCard post={withoutRoll(p)} own={p.rollNo === student.rollNo} />
            </li>
          ))}
        </ul>
      )}
      <div className={styles.pager}>
        {page > 1 && (
          <Link href={href(sort, page - 1)} className="btn btn--ghost btn--sm">
            ← Newer
          </Link>
        )}
        {page * PAGE < total && (
          <Link href={href(sort, page + 1)} className="btn btn--ghost btn--sm">
            More →
          </Link>
        )}
      </div>
    </div>
  );
}
