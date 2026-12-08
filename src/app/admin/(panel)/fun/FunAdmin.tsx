'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/client-api';
import { FUN_LANES, type FunLane } from '@/lib/fun/model';
import type { FunQueueItem } from '@/lib/fun/repo';
import { formatDateTime } from '@/lib/time';
import styles from '../../admin.module.css';
import css from './fun-admin.module.css';

const laneLabel = (lane: FunLane) => FUN_LANES.find((l) => l.id === lane)?.label ?? lane;

export function FunAdmin({ queue, live }: { queue: FunQueueItem[]; live: FunQueueItem[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDown, setConfirmDown] = useState<string | null>(null);
  const [lanes, setLanes] = useState<Record<string, FunLane>>({});

  async function review(p: FunQueueItem, action: 'approve' | 'decline') {
    setBusy(p.id);
    const lane = lanes[p.id];
    const res = await api(`/api/admin/fun/${p.id}`, { action, ...(lane && lane !== p.lane && p.lane !== 'sticker' ? { lane } : {}) });
    setBusy(null);
    if (!res.ok) return setMsg({ text: res.error, ok: false });
    setMsg({ text: action === 'approve' ? `Approved — it’s on the wall now.` : 'Declined and deleted.', ok: true });
    router.refresh();
  }

  async function takeDown(id: string) {
    setBusy(id);
    const res = await api(`/api/admin/fun/${id}`, undefined, 'DELETE');
    setBusy(null);
    setConfirmDown(null);
    if (!res.ok) return setMsg({ text: res.error, ok: false });
    setMsg({ text: 'Taken down.', ok: true });
    router.refresh();
  }

  return (
    <>
      {msg && (
        <p className={`notice ${msg.ok ? 'notice--ok' : 'notice--warn'}`} role={msg.ok ? 'status' : 'alert'}>
          {msg.text}
        </p>
      )}

      <section className={styles.panel} aria-labelledby="fun-queue">
        <h2 className={styles.panelTitle} id="fun-queue">
          Waiting for you <span className="count tabular">({queue.length})</span>
        </h2>
        {queue.length === 0 ? (
          <p className={styles.dim}>Nothing waiting. New posts appear here.</p>
        ) : (
          <ul className={css.grid}>
            {queue.map((p) => (
              <li key={p.id} className={css.item} data-testid="fun-queue-item">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/fun/${p.id}/image`} alt={p.caption ?? 'Posted image'} className={p.lane === 'sticker' ? css.sticker : css.img} />
                <div className={css.meta}>
                  <div>
                    <strong>{p.fullName}</strong> <span className={styles.dim}>{p.rollNo}</span>
                  </div>
                  <div className={styles.dim}>
                    {formatDateTime(p.createdAt)} · {(p.bytes / 1024).toFixed(0)} KB
                  </div>
                  {p.caption && <p className={css.caption}>“{p.caption}”</p>}
                  {p.lane === 'sticker' ? (
                    <p className={styles.dim}>Sticker</p>
                  ) : (
                    <label className={css.lane}>
                      Lane{' '}
                      <select value={lanes[p.id] ?? p.lane} onChange={(e) => setLanes({ ...lanes, [p.id]: e.target.value as FunLane })}>
                        <option value="section">{laneLabel('section')}</option>
                        <option value="ooc">{laneLabel('ooc')}</option>
                      </select>
                    </label>
                  )}
                  <div className={styles.actions}>
                    <button type="button" className="btn btn--accent btn--sm" disabled={busy !== null} onClick={() => review(p, 'approve')}>
                      Approve
                    </button>
                    <button type="button" className="btn btn--ghost btn--sm" disabled={busy !== null} onClick={() => review(p, 'decline')}>
                      Decline
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.panel} aria-labelledby="fun-live">
        <h2 className={styles.panelTitle} id="fun-live">
          On the wall <span className="count tabular">({live.length})</span>
        </h2>
        {live.length === 0 ? (
          <p className={styles.dim}>Nothing approved yet.</p>
        ) : (
          <ul className={css.grid}>
            {live.map((p) => (
              <li key={p.id} className={css.item} data-testid="fun-live-item">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/fun/${p.id}/image`} alt={p.caption ?? 'Posted image'} className={p.lane === 'sticker' ? css.sticker : css.img} loading="lazy" />
                <div className={css.meta}>
                  <div>
                    <strong>{p.fullName}</strong> · <span className={styles.dim}>{laneLabel(p.lane)}</span>
                  </div>
                  {p.caption && <p className={css.caption}>“{p.caption}”</p>}
                  <div className={styles.dim}>
                    😂 {p.counts.laugh} · 🔥 {p.counts.fire} · 💀 {p.counts.skull}
                  </div>
                  <div className={styles.actions}>
                    {confirmDown === p.id ? (
                      <>
                        <button type="button" className="btn btn--accent btn--sm" disabled={busy !== null} onClick={() => takeDown(p.id)}>
                          Yes, take it down
                        </button>
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmDown(null)}>
                          Keep it
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn btn--ghost btn--sm" disabled={busy !== null} onClick={() => setConfirmDown(p.id)}>
                        Take down
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
