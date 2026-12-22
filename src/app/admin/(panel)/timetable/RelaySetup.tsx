'use client';

import { useId, useState } from 'react';
import { api } from '@/lib/client-api';
import { formatDateTime, relativeTime } from '@/lib/time';
import { ScriptBox, unreachable } from '../ScriptBox';
import { isGoogleLink, StatusNote, type Diagnostics, type PanelProps, type SaveResult, type Status } from './shared';
import styles from '../../admin.module.css';
import css from './timetable-admin.module.css';

interface Setup {
  script: string;
  endpoint: string;
}

export function RelaySetup({ d, now, onSaved }: PanelProps) {
  const uid = useId();
  const active = d.config.mode === 'relay';
  const copy = d.cache && d.cache.kind === 'relay' ? d.cache : null;
  const [url, setUrl] = useState(isGoogleLink(d.config.url) ? d.config.url : '');
  const [busy, setBusy] = useState<'generate' | 'activate' | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const [setup, setSetup] = useState<Setup | null>(null);

  const quiet = Boolean(active && copy && now - Date.parse(copy.checkedAt) > d.relayQuietHours * 3600_000);

  async function generate() {
    if (
      d.config.hasRelayKey &&
      !confirm('Generate a new setup script? The script you set up before stops working until you paste the new one into Apps Script.')
    ) {
      return;
    }
    setBusy('generate');
    setStatus(null);
    const res = await api<Setup & { diagnostics: Diagnostics }>('/api/admin/timetable/relay-key', { url: url.trim() || undefined });
    setBusy(null);
    if (!res.ok) return setStatus({ kind: 'error', text: res.error });
    setSetup({ script: res.data.script, endpoint: res.data.endpoint });
    onSaved(res.data.diagnostics);
    setStatus({ kind: 'ok', text: 'Your setup script is ready below. Copy it now — for safety it is shown only once. The site now takes the timetable from the relay.' });
  }

  async function activate() {
    setBusy('activate');
    setStatus(null);
    const res = await api<SaveResult>('/api/admin/timetable', { mode: 'relay' }, 'PUT');
    setBusy(null);
    if (!res.ok) return setStatus({ kind: 'error', text: res.error });
    onSaved(res.data.diagnostics);
    setStatus({ kind: 'ok', text: 'Switched back to the relay. Its next run, within 2 hours, brings the timetable up to date.' });
  }

  return (
    <section className={css.sub} aria-labelledby={`${uid}-title`}>
      <h3 id={`${uid}-title`} className={css.subTitle}>
        Apps Script <em>relay</em>
      </h3>
      <p className={css.explain}>
        A short script runs in your own Google account — the one that can open the restricted timetable — and sends the workbook here whenever it
        changes. The sheet’s sharing stays exactly as it is.
      </p>

      <dl className={css.facts}>
        <div>
          <dt>Setup script</dt>
          <dd>
            {d.config.hasRelayKey ? (
              <span className="pill pill--ok">
                <span className="dot" aria-hidden="true" /> Generated
              </span>
            ) : (
              'Not set up yet'
            )}
          </dd>
        </div>
        <div>
          <dt>Last check-in</dt>
          <dd>
            {copy ? (
              <>
                <time dateTime={copy.checkedAt}>{relativeTime(copy.checkedAt, now)}</time> <span className={styles.dim}>· {formatDateTime(copy.checkedAt)}</span>
              </>
            ) : d.config.hasRelayKey ? (
              'Waiting for the first run'
            ) : (
              '—'
            )}
          </dd>
        </div>
        {active && copy?.receivedAt && (
          <div>
            <dt>Last full check</dt>
            <dd>
              <time dateTime={copy.receivedAt}>{relativeTime(copy.receivedAt, now)}</time>{' '}
              <span className={styles.dim}>· the whole file is re-read for Section E at least every 6 hours</span>
            </dd>
          </div>
        )}
        {copy?.sourceModifiedAt && (
          <div>
            <dt>Sheet last edited</dt>
            <dd>{formatDateTime(copy.sourceModifiedAt)}</dd>
          </div>
        )}
        {copy?.lastError && (
          <div>
            <dt>Last problem</dt>
            <dd className={css.factError}>
              {copy.lastError.message} ({formatDateTime(copy.lastError.at)})
            </dd>
          </div>
        )}
      </dl>

      {quiet && (
        <p className="notice notice--warn">
          The relay hasn’t checked in for over {d.relayQuietHours} hours, so students see a note that the timetable may be out of date. Open the project on
          script.google.com and look under <strong>Executions</strong> for errors; running <strong>setUp</strong> again restarts it.
        </p>
      )}

      {!active && d.config.hasRelayKey && (
        <div className={styles.actions}>
          <button type="button" className="btn btn--ghost" onClick={activate} disabled={busy !== null}>
            {busy === 'activate' ? 'Switching…' : 'Use my existing relay again'}
          </button>
          <span className="hint">If the script you set up before is still running.</span>
        </div>
      )}

      <form
        className={css.linkRow}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          generate();
        }}
      >
        <label className="field">
          <span>Google Sheet link</span>
          <input
            className="input"
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://docs.google.com/spreadsheets/d/…/edit"
            aria-describedby={`${uid}-link-hint`}
          />
        </label>
        <button type="submit" className="btn btn--accent" disabled={busy !== null}>
          {busy === 'generate' ? 'Generating…' : d.config.hasRelayKey ? 'Generate a new setup script' : 'Generate setup script'}
        </button>
      </form>
      <p id={`${uid}-link-hint`} className="hint">
        Open the timetable in your browser and copy the address bar. Nothing about the sheet’s sharing needs to change.
      </p>
      <StatusNote status={status} />

      {setup && <ScriptBox key={setup.script} script={setup.script} />}
      {setup && unreachable(setup.endpoint) && (
        <p className="notice notice--warn">
          Google can’t reach <code className={css.code}>{setup.endpoint}</code>. Generate the script from the live site (or set{' '}
          <code className={css.code}>NEXT_PUBLIC_SITE_URL</code>), otherwise the relay has nowhere to send the timetable.
        </p>
      )}

      <ol className={css.steps} role="list" aria-label="Setting up the relay">
        <li>
          <span>
            Open{' '}
            <a className="link" href="https://script.google.com/" target="_blank" rel="noopener noreferrer">
              script.google.com
            </a>{' '}
            while signed in to the Google account that can open the timetable.
          </span>
        </li>
        <li>
          <span>
            <strong>New project</strong> → delete the sample code → paste {setup ? 'the script above' : 'the setup script'} → <strong>Save</strong>.
          </span>
        </li>
        <li>
          <span>
            In the toolbar choose <strong>setUp</strong> and press <strong>Run</strong>; allow access when Google asks. It may say the app is unverified — it
            is your own script: <strong>Advanced</strong> → <strong>Go to project</strong>.
          </span>
        </li>
        <li>
          <span>That’s it: it checks every 2 hours and sends changes.</span>
        </li>
      </ol>
      <ul className={`hint ${css.hintList}`}>
        <li>Generating a new script invalidates the previous one.</li>
        <li>If the college’s Google account blocks Apps Script, use manual upload instead.</li>
        <li>The script holds a private key that lets it update the timetable — keep it to yourself.</li>
        <li>Moving to another source later? Delete the Apps Script project too, so Google stops emailing you about failed runs.</li>
      </ul>
    </section>
  );
}
