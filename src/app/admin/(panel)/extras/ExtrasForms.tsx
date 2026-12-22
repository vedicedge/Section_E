'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { api } from '@/lib/client-api';
import { todayISO } from '@/lib/time';
import type { MockLink, Promotion } from '@/lib/extras';
import type { StudyMaterial } from '@/lib/study';
import { studySource } from '@/lib/study-links';
import styles from '../../admin.module.css';

type Kind = 'promotions' | 'mock-links' | 'study-materials';

/** What has been added so far, each with a Delete button. */
function Added<T extends { id: string; title: string }>({ items, onDelete, children }: { items: T[]; onDelete: (item: T) => void; children: (item: T) => ReactNode }) {
  if (!items.length) return null;
  return (
    <ul style={{ listStyle: 'none', padding: 0, margin: '16px 0 0', display: 'grid', gap: 10 }}>
      {items.map((item) => (
        <li key={item.id} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          {children(item)}
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => onDelete(item)}>
            Delete
          </button>
        </li>
      ))}
    </ul>
  );
}

export function ExtrasForms({ promotions, links, study }: { promotions: Promotion[]; links: MockLink[]; study: StudyMaterial[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<Kind | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  /** Posters go as a form, for the image; the rest as JSON. */
  const add = (kind: Kind, saved: string) => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setBusy(kind);
    setMsg(null);
    const res = await api(`/api/admin/${kind}`, kind === 'promotions' ? data : Object.fromEntries(data));
    setBusy(null);
    if (!res.ok) return setMsg(res.error);
    form.reset();
    setMsg(saved);
    router.refresh();
  };

  const remove = (kind: Kind) => async (item: { id: string; title: string }) => {
    if (!confirm(`Delete “${item.title}”?`)) return;
    const res = await api(`/api/admin/${kind}/${item.id}`, undefined, 'DELETE');
    if (!res.ok) return setMsg(res.error);
    router.refresh();
  };

  const today = todayISO();
  return (
    <>
      {msg && (
        <p className="notice" role="status">
          {msg}
        </p>
      )}
      <form className={styles.panel} onSubmit={add('promotions', 'Poster added.')}>
        <h2 className={styles.panelTitle}>Add an event poster</h2>
        <div className={styles.row2}>
          <label className="field">
            <span className="label">Title</span>
            <input className="input" name="title" required maxLength={120} placeholder="e.g. Annual fest — Saturday" />
          </label>
          <label className="field">
            <span className="label">Link (optional)</span>
            <input className="input" name="link" type="url" placeholder="https://… registration page" />
          </label>
          <label className="field">
            <span className="label">Show from</span>
            <input className="input" name="startsOn" type="date" required defaultValue={today} />
          </label>
          <label className="field">
            <span className="label">Show until</span>
            <input className="input" name="endsOn" type="date" required defaultValue={today} />
          </label>
        </div>
        <label className="field">
          <span className="label">Poster image (JPG, PNG or WebP, up to 3 MB)</span>
          <input className="input" name="file" type="file" accept="image/jpeg,image/png,image/webp,image/gif" required />
        </label>
        <div className={styles.actions}>
          <button className="btn btn--accent" disabled={busy !== null}>
            {busy === 'promotions' ? 'Uploading…' : 'Add poster'}
          </button>
        </div>
        <Added items={promotions} onDelete={remove('promotions')}>
          {(p) => (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/promotions/${p.id}`} alt="" width={56} height={56} style={{ objectFit: 'cover', borderRadius: 8 }} />
              <span style={{ flex: 1 }}>
                <strong>{p.title}</strong>
                <br />
                <span className={styles.dim}>
                  {p.startsOn} → {p.endsOn}
                  {p.endsOn < today ? ' (ended)' : p.startsOn <= today ? ' (showing now)' : ' (scheduled)'}
                </span>
              </span>
            </>
          )}
        </Added>
      </form>

      <form className={styles.panel} onSubmit={add('mock-links', 'Mock test added.')}>
        <h2 className={styles.panelTitle}>Add a mock test made in Claude</h2>
        <p className={styles.dim}>In Claude, publish the artifact, copy its link (Share → copy link) and paste it here.</p>
        <div className={styles.row2}>
          <label className="field">
            <span className="label">Title</span>
            <input className="input" name="title" required maxLength={120} placeholder="e.g. OLT Mock 4 — Corporate Finance" />
          </label>
          <label className="field">
            <span className="label">Artifact link</span>
            <input className="input" name="url" type="url" required placeholder="https://claude.ai/public/artifacts/…" />
          </label>
        </div>
        <div className={styles.actions}>
          <button className="btn btn--accent" disabled={busy !== null}>
            {busy === 'mock-links' ? 'Saving…' : 'Add mock test'}
          </button>
        </div>
        <Added items={links} onDelete={remove('mock-links')}>
          {(l) => (
            <a href={l.url} target="_blank" rel="noopener noreferrer" style={{ flex: 1 }}>
              {l.title}
            </a>
          )}
        </Added>
      </form>

      <form className={styles.panel} onSubmit={add('study-materials', 'Study material added.')}>
        <h2 className={styles.panelTitle}>Add study material</h2>
        <p className={styles.dim}>
          Paste a link to notes (Google Drive, Docs, a PDF) or a YouTube video. It appears on the Study material page for registered students.
          For Drive files, set sharing so your classmates can open them.
        </p>
        <div className={styles.row2}>
          <label className="field">
            <span className="label">Subject (optional)</span>
            <input className="input" name="subject" maxLength={40} placeholder="e.g. TOD" />
          </label>
          <label className="field">
            <span className="label">Title</span>
            <input className="input" name="title" required maxLength={160} placeholder="e.g. Quiz 1 prep notes" />
          </label>
        </div>
        <label className="field">
          <span className="label">Link</span>
          <input className="input" name="url" type="url" required placeholder="https://drive.google.com/… or https://youtu.be/…" />
        </label>
        <div className={styles.actions}>
          <button className="btn btn--accent" disabled={busy !== null}>
            {busy === 'study-materials' ? 'Saving…' : 'Add study material'}
          </button>
        </div>
        <Added items={study} onDelete={remove('study-materials')}>
          {(m) => (
            <a href={m.url} target="_blank" rel="noopener noreferrer" style={{ flex: 1 }}>
              {m.subject ? `${m.subject} · ` : ''}
              {m.title} <span className={styles.dim}>({studySource(m.url)})</span>
            </a>
          )}
        </Added>
      </form>
    </>
  );
}
