import Link from 'next/link';
import styles from './fun.module.css';

/** What visitors without a roll number see: the corner is for Section E only. */
export function Teaser({ next }: { next: string }) {
  return (
    <div className="container page">
      <header className={styles.head}>
        <p className="eyebrow">Fun corner · Members only</p>
        <h1 className="page-title">Fun corner</h1>
        <p className={styles.lede}>Section E’s memes and WhatsApp stickers. Register with your roll number to see them and post your own.</p>
      </header>
      <Link href={`/register?next=${encodeURIComponent(next)}`} className="btn btn--accent">
        Register to see it
      </Link>
    </div>
  );
}
