'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/client-api';
import { FUN_REACTIONS, type FunReaction } from '@/lib/fun/model';
import type { FunPost, ReactionCounts } from '@/lib/fun/repo';
import styles from './fun.module.css';

/** One meme or sticker: image, caption, who posted it, reactions, and for stickers "Save for WhatsApp". */
/** The post as sent to the browser: without the poster's roll number. */
export type CardPost = Omit<FunPost, 'rollNo'>;

export function PostCard({ post, own }: { post: CardPost; own: boolean }) {
  const router = useRouter();
  const [counts, setCounts] = useState<ReactionCounts>(post.counts);
  const [mine, setMine] = useState<FunReaction[]>(post.mine);
  const [note, setNote] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const src = `/api/fun/${post.id}/image`;
  const sticker = post.lane === 'sticker';

  async function react(kind: FunReaction) {
    const res = await api<{ counts: ReactionCounts; mine: FunReaction[] }>(`/api/fun/${post.id}/react`, { kind });
    if (!res.ok) return setNote(res.error);
    setCounts(res.data.counts);
    setMine(res.data.mine);
  }

  async function saveSticker() {
    try {
      const blob = await (await fetch(src)).blob();
      const ext = blob.type === 'image/png' ? 'png' : 'webp';
      const file = new File([blob], `section-e-sticker.${ext}`, { type: blob.type });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      setNote('Saved. In WhatsApp, open stickers → Create → pick it from your photos.');
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') setNote('Couldn’t save it. Long-press the sticker to save the image instead.');
    }
  }

  async function remove() {
    const res = await api(`/api/fun/${post.id}`, undefined, 'DELETE');
    if (!res.ok) return setNote(res.error);
    router.refresh();
  }

  return (
    <article className={`${styles.card} ${sticker ? styles.stickerCard : ''}`} data-testid="fun-post">
      <a href={src} target="_blank" rel="noopener" className={styles.media} aria-label={`Open ${sticker ? 'sticker' : 'meme'} full size`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={post.caption ?? (sticker ? 'Sticker' : 'Meme')} width={post.width} height={post.height} loading="lazy" decoding="async" />
      </a>
      {post.caption && <p className={styles.caption}>{post.caption}</p>}
      <div className={styles.byline}>
        <span className={styles.name}>{post.name}</span>
        {own && !confirmDelete && (
          <button type="button" className={styles.linkBtn} onClick={() => setConfirmDelete(true)}>
            Delete
          </button>
        )}
        {own && confirmDelete && (
          <span className={styles.confirm}>
            <button type="button" className={styles.linkBtn} onClick={remove}>
              Yes, delete
            </button>
            <button type="button" className={styles.linkBtn} onClick={() => setConfirmDelete(false)}>
              Keep
            </button>
          </span>
        )}
      </div>
      <div className={styles.reactions} role="group" aria-label="Reactions">
        {FUN_REACTIONS.map((r) => (
          <button
            key={r.id}
            type="button"
            className={styles.reaction}
            aria-pressed={mine.includes(r.id)}
            aria-label={`${r.label}: ${counts[r.id]}`}
            onClick={() => react(r.id)}
          >
            <span aria-hidden>{r.emoji}</span> <span className="tabular" data-testid={`count-${r.id}`}>{counts[r.id]}</span>
          </button>
        ))}
      </div>
      {sticker && (
        <button type="button" className={`btn btn--ghost btn--sm ${styles.save}`} onClick={saveSticker}>
          Save for WhatsApp
        </button>
      )}
      {note && (
        <p className={styles.small} role="status">
          {note}
        </p>
      )}
    </article>
  );
}
