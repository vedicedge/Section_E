'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Notice } from '@/lib/alerts';
import { formatDateTime } from '@/lib/time';
import board from '@/components/Board.module.css';
import styles from './alerts.module.css';

/** Announcements, newest first. Opening the page counts them as seen; "New" stays until the next visit. */
export function Notices({ notices }: { notices: Notice[] }) {
  const router = useRouter();
  const [fresh] = useState(() => new Set(notices.filter((n) => !n.seen).map((n) => n.id)));
  const unseen = notices
    .filter((n) => !n.seen)
    .map((n) => n.id)
    .join(',');

  useEffect(() => {
    if (!unseen) return;
    fetch('/api/announcements/seen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: unseen.split(',') }),
    })
      .then((res) => {
        if (res.ok) router.refresh(); // so the menu's count drops
      })
      .catch(() => undefined);
  }, [unseen, router]);

  return (
    <section aria-labelledby="notices-title">
      <h2 id="notices-title" className={styles.groupTitle}>
        Notices
      </h2>
      {notices.length === 0 ? (
        <p className={styles.nothing}>No notices right now.</p>
      ) : (
        <ul className={`${board.list} ${styles.notices}`}>
          {notices.map((n) => (
            <li key={n.id} className={board.card} data-testid="announcement">
              <h3 className={board.cardTitle}>
                {(fresh.has(n.id) || !n.seen) && <span className={board.new}>New</span>}
                {n.title}
              </h3>
              {n.body && <p className={board.cardBody}>{n.body}</p>}
              {n.link && (
                <a href={n.link} target="_blank" rel="noopener noreferrer" className="arrow-link">
                  Open the link<span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
              <span className={board.meta}>Posted {formatDateTime(n.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
