import type { Promotion } from '@/lib/extras';
import { formatDay } from '@/lib/time';
import alerts from './alerts.module.css';
import styles from './events.module.css';

/** Event posters, each until its event is over. */
export function Events({ posters }: { posters: Promotion[] }) {
  return (
    <section aria-labelledby="events-title">
      <h2 id="events-title" className={alerts.groupTitle}>
        Events
      </h2>
      <ul className={styles.grid} data-testid="posters">
        {posters.map((p) => (
          <li key={p.id} id={`poster-${p.id}`} className={styles.poster}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className={styles.full} src={`/api/promotions/${p.id}`} alt={p.title} loading="lazy" />
            <h3 className={styles.posterTitle}>{p.title}</h3>
            <div className={styles.posterMeta}>
              <span className={styles.until}>Until {formatDay(p.endsOn)}</span>
              {p.link && (
                <a className="btn btn--accent btn--sm" href={p.link} target="_blank" rel="noopener noreferrer">
                  Details
                  <span className="sr-only"> for {p.title} (opens in a new tab)</span>
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
