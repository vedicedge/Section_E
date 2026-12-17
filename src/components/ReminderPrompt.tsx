'use client';

import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { mayPrompt, PROMPT_KEY, readPromptRecord } from '@/lib/reminder-prompt';
import { HomeScreenSteps } from './HomeScreenSteps';
import { useReminders } from './useReminders';
import styles from './ReminderPrompt.module.css';

/** Long enough to see the page first. */
const DELAY_MS = 4000;
const THANKS_MS = 4000;

/** Counts this showing. False when the device can't remember it, so it would show on every visit. */
function claimShowing(): boolean {
  try {
    const record = readPromptRecord(localStorage.getItem(PROMPT_KEY));
    if (!mayPrompt(record, Date.now())) return false;
    localStorage.setItem(PROMPT_KEY, JSON.stringify({ shown: record.shown + 1, at: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

/**
 * Invites a signed-in student to turn notifications on. Our own sheet comes first and the browser's
 * question only after a tap, because a "Block" there can't be asked again. It doesn't cover the page
 * or take the focus, and it shows at most three times on a device, a week apart.
 */
export function ReminderPrompt({ rollNo, configured }: { rollNo: string; configured: boolean }) {
  const { state, ios, busy, message, error, turnOn } = useReminders(rollNo, configured);
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const wanted = state === 'off' || state === 'ios';

  useEffect(() => {
    if (open || !wanted) return;
    const timer = setTimeout(() => {
      if (navigator.onLine && claimShowing()) setOpen(true);
    }, DELAY_MS);
    return () => clearTimeout(timer);
  }, [open, wanted]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // Turned on (here or with the switch on Alerts): say so briefly, then leave.
  useEffect(() => {
    if (!open || state !== 'on') return;
    const timer = setTimeout(() => setOpen(false), THANKS_MS);
    return () => clearTimeout(timer);
  }, [open, state]);

  if (!open) return null;

  const close = (label: string) => (
    <button type="button" className="btn btn--ghost" onClick={() => setOpen(false)}>
      {label}
    </button>
  );

  let title = 'Don’t miss a deadline';
  let body = 'Get homework reminders, new notices and your placement talks on this device.';
  if (state === 'on') {
    title = 'You’re all set';
    body = 'Notifications are on for this device. You can turn them off on the Alerts page.';
  } else if (state === 'denied') {
    title = 'Notifications are blocked';
    body = ios
      ? 'To allow them, open Settings, then Notifications, then Section E.'
      : 'To allow them, open this site’s settings from the icon beside the address bar, then reload the page.';
  } else if (state === 'ios') {
    body = 'Get homework reminders, new notices and your placement talks. On iPhone and iPad, Section E has to be on your home screen first:';
  }

  return createPortal(
    <div className={styles.sheet} role="dialog" aria-labelledby={titleId} data-testid="reminder-prompt">
      <h2 id={titleId} className={styles.title}>
        {title}
      </h2>
      <p className={styles.body} role="status">
        {state === 'off' && message ? message : body}
      </p>
      {state === 'ios' && <HomeScreenSteps />}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        {state === 'off' && (
          <button type="button" className="btn btn--accent" onClick={turnOn} disabled={busy}>
            {busy ? 'Turning on…' : 'Turn on notifications'}
          </button>
        )}
        {close(state === 'off' ? 'Not now' : state === 'ios' ? 'Got it' : 'Close')}
      </div>
    </div>,
    document.body,
  );
}
