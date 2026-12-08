'use client';

import { useRouter } from 'next/navigation';
import { useId, useRef, useState, type FormEvent } from 'react';
import { FUN_LANES, MAX_CAPTION, type FunLane } from '@/lib/fun/model';
import { encodeMeme, encodeSticker } from './encode';
import styles from './fun.module.css';

/** "+ Post": choose a lane, an optional caption and an image. It goes to the admin for approval. */
export function Composer() {
  const router = useRouter();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [lane, setLane] = useState<FunLane>('section');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const file = data.get('file');
    if (!(file instanceof File) || file.size === 0) return setMsg({ text: 'Choose an image first.', ok: false });
    setBusy(true);
    setMsg(null);
    try {
      const blob = lane === 'sticker' ? await encodeSticker(file) : await encodeMeme(file);
      const ext = blob.type.split('/')[1] ?? 'img';
      const body = new FormData();
      body.set('lane', lane);
      body.set('caption', String(data.get('caption') ?? ''));
      body.set('file', new File([blob], `post.${ext}`, { type: blob.type }));
      const res = await fetch('/api/fun', { method: 'POST', body });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error?.message ?? 'That didn’t post. Try again.');
      formRef.current?.reset();
      setMsg({ text: 'Sent to the admin for approval. It shows up on the wall once it’s approved.', ok: true });
      router.refresh();
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : 'That didn’t post. Try again.', ok: false });
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className={styles.composerBar}>
        <button type="button" className="btn btn--accent" onClick={() => setOpen(true)}>
          + Post
        </button>
        {msg && (
          <p className={`notice ${msg.ok ? 'notice--ok' : 'notice--warn'}`} role={msg.ok ? 'status' : 'alert'}>
            {msg.text}
          </p>
        )}
      </div>
    );
  }

  return (
    <form ref={formRef} className={styles.composer} onSubmit={submit} aria-labelledby={`${uid}-t`}>
      <h2 id={`${uid}-t`} className={styles.composerTitle}>
        Post to the Fun corner
      </h2>
      <fieldset className={styles.lanePick}>
        <legend>Where does it go?</legend>
        {FUN_LANES.map((l) => (
          <label key={l.id} className={styles.laneOption}>
            <input type="radio" name="lane" value={l.id} checked={lane === l.id} onChange={() => setLane(l.id)} />
            <span>
              <strong>{l.label}</strong>
              <small>{l.blurb}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <label className={styles.field}>
        <span>Image</span>
        <input type="file" name="file" accept="image/png,image/jpeg,image/webp" required />
        {lane === 'sticker' && <small>Use a cut-out with a see-through background (PNG works best). It’s fitted into a 512×512 square.</small>}
      </label>
      <label className={styles.field}>
        <span>Caption (optional)</span>
        <input type="text" name="caption" maxLength={MAX_CAPTION} placeholder="CF lecture, Tuesday" />
      </label>
      <p className={styles.small}>Your name shows on the post. Everything is checked by the admin before it goes live.</p>
      {msg && (
        <p className={`notice ${msg.ok ? 'notice--ok' : 'notice--warn'}`} role={msg.ok ? 'status' : 'alert'}>
          {msg.text}
        </p>
      )}
      <div className={styles.composerActions}>
        <button className="btn btn--accent" disabled={busy}>
          {busy ? 'Sending…' : 'Send for approval'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => setOpen(false)} disabled={busy}>
          Close
        </button>
      </div>
    </form>
  );
}
