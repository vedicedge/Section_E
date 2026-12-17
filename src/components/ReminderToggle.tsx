'use client';

import { useId, type ReactNode } from 'react';
import { HomeScreenSteps } from './HomeScreenSteps';
import { useReminders } from './useReminders';
import styles from './ReminderToggle.module.css';

/** The notifications switch on the Alerts page. */
export function ReminderToggle({ rollNo, configured = true }: { rollNo: string; configured?: boolean }) {
  const { state, ios, busy, message, error, turnOn, turnOff } = useReminders(rollNo, configured);
  const titleId = useId();

  let status: ReactNode = null;
  if (state === 'checking') status = 'Checking this device…';
  else if (state === 'unconfigured') status = 'Notifications aren’t switched on for the section yet.';
  else if (state === 'unsupported') status = 'This browser can’t show notifications.';
  else if (state === 'denied')
    status = ios
      ? 'Notifications are blocked for Section E. Allow them in Settings → Notifications → Section E, then reopen the app.'
      : 'Notifications are blocked for this site. Allow them in your browser’s site settings (the icon beside the address bar), then reload this page.';
  else if (state === 'on') status = 'On for this device.';
  else if (state === 'ios') status = 'On iPhone and iPad, notifications work once Section E is on your home screen:';

  return (
    <section className={styles.card} aria-labelledby={titleId} data-state={state}>
      <Bell className={styles.art} />
      <div className={styles.body}>
        <div className={styles.top}>
          <h2 id={titleId} className={styles.title}>
            Notifications
          </h2>
          {state === 'on' && (
            <span className="pill pill--ok">
              <span className="dot" aria-hidden /> On
            </span>
          )}
          {(state === 'off' || state === 'denied') && <span className="pill pill--muted">Off</span>}
        </div>
        <p className={styles.copy}>Homework the evening before it’s due, new notices and your placement talks, on this device.</p>
        <p className={styles.status} role="status" aria-live="polite">
          {message ?? status}
        </p>
        {state === 'ios' && <HomeScreenSteps />}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
      {(state === 'off' || state === 'on' || state === 'checking') && (
        <div className={styles.actions}>
          {state === 'checking' && <span className={`skeleton ${styles.placeholder}`} aria-hidden />}
          {state === 'off' && (
            <button type="button" className="btn btn--accent" onClick={turnOn} disabled={busy}>
              {busy ? 'Turning on…' : 'Turn on notifications'}
            </button>
          )}
          {state === 'on' && (
            <button type="button" className="btn btn--ghost" onClick={turnOff} disabled={busy}>
              {busy ? 'Turning off…' : 'Turn off'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function Bell({ className }: { className?: string }) {
  const hatch = useId();
  return (
    <svg className={className} viewBox="0 0 48 56" fill="none" aria-hidden>
      <defs>
        <pattern id={hatch} width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <line x1="0" y1="0" x2="0" y2="2.4" stroke="currentColor" strokeWidth="0.6" />
        </pattern>
      </defs>
      <g stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" strokeLinecap="round">
        <circle cx="24" cy="5" r="2.6" />
        <path d="M24 7.6 C14.5 8.5 10 15.5 10 24 V34 L5 41 H43 L38 34 V24 C38 15.5 33.5 8.5 24 7.6 Z" />
        <path d="M30 12.5 C34 15 35 20 35 24 V35 L38.5 40 H28 C31 33 31.5 21 30 12.5 Z" fill={`url(#${hatch})`} stroke="none" />
        <path d="M5 41 H43" strokeWidth="1.6" />
        <path d="M19 45 C19.5 48.5 21.5 50.5 24 50.5 C26.5 50.5 28.5 48.5 29 45" />
        <path d="M14 26 C14 19 17 14 21 12.5" strokeWidth="0.8" />
      </g>
    </svg>
  );
}
