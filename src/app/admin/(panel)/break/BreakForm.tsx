'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/client-api';
import styles from '../../admin.module.css';

export function BreakForm({ status, on, from, until }: { status: string; on: boolean; from: string; until: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const res = await api('/api/admin/term-break', { on: data.get('on') === 'on', from: data.get('from'), until: data.get('until') }, 'PUT');
    setBusy(false);
    if (!res.ok) return setError(res.error);
    router.refresh();
  }

  return (
    <form className={styles.panel} onSubmit={save}>
      <p className="notice" role="status">
        {status}
      </p>
      <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <input type="checkbox" name="on" defaultChecked={on} /> Close the site between these times
      </label>
      <div className={styles.row2}>
        <label className="field">
          <span className="label">Closes</span>
          <input className="input" type="datetime-local" name="from" required defaultValue={from} />
        </label>
        <label className="field">
          <span className="label">Comes back</span>
          <input className="input" type="datetime-local" name="until" required defaultValue={until} />
        </label>
      </div>
      <p className={styles.dim}>
        Times are in India time. During the break, the evening homework reminder and the placement talk reminders are not sent. Notifications you
        send yourself from Admin still go out.
      </p>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button className="btn btn--accent" disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <a className="btn btn--ghost" href="/break" target="_blank" rel="noopener">
          See the break page
        </a>
      </div>
    </form>
  );
}
