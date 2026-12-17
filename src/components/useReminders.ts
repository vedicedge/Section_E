'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';

export type ReminderState = 'checking' | 'unconfigured' | 'ios' | 'unsupported' | 'denied' | 'off' | 'on';

const VAPID_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';
/** Which student this browser's subscription was last saved for, so a shared device re-binds once. */
const OWNER_KEY = 'se.reminders.owner';
/** Re-save the subscription at most daily, so one the server pruned (or lost) comes back on its own. */
const RESYNC_MS = 24 * 60 * 60 * 1000;
/** Sent when reminders are turned on or off, so everything on the page that shows it agrees. */
const CHANGED = 'se:reminders-changed';

interface Owner {
  endpoint: string;
  roll: string;
  at: number;
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = window.atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** False when the subscription was made with an older server key (pushes to it would be rejected). */
function sameKey(existing: ArrayBuffer | null | undefined, key: Uint8Array): boolean {
  if (!existing) return true;
  const a = new Uint8Array(existing);
  return a.length === key.length && a.every((v, i) => v === key[i]);
}

function pushSupported(): boolean {
  // Firefox private windows and insecure origins expose the property but leave it undefined.
  return Boolean(navigator.serviceWorker) && 'PushManager' in window && 'Notification' in window;
}

function isIOS(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function askPermission(): Promise<NotificationPermission> {
  return new Promise((resolve) => {
    // Older Safari only supports the callback form.
    const result = Notification.requestPermission(resolve);
    if (result) result.then(resolve, () => resolve(Notification.permission));
  });
}

function readOwner(): Owner | null {
  try {
    const value = JSON.parse(localStorage.getItem(OWNER_KEY) ?? 'null');
    if (!value || typeof value.endpoint !== 'string' || typeof value.roll !== 'string') return null;
    return { endpoint: value.endpoint, roll: value.roll, at: typeof value.at === 'number' ? value.at : 0 };
  } catch {
    return null;
  }
}

function writeOwner(value: Omit<Owner, 'at'> | null) {
  try {
    if (value) localStorage.setItem(OWNER_KEY, JSON.stringify({ ...value, at: Date.now() }));
    else localStorage.removeItem(OWNER_KEY);
  } catch {
    // Storage blocked (private mode): the server still has the subscription.
  }
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration('/');
  return reg ? reg.pushManager.getSubscription() : null;
}

/** This device's notifications for one student: where they stand, and turning them on or off. */
export function useReminders(rollNo: string, configured: boolean) {
  const enabled = configured && Boolean(VAPID_KEY);
  const [state, setState] = useState<ReminderState>(enabled ? 'checking' : 'unconfigured');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ios, setIos] = useState(false);

  // Look up this device's existing subscription without ever prompting.
  const check = useCallback(
    async (stale: () => boolean) => {
      const iosDevice = isIOS();
      setIos(iosDevice);
      if (!pushSupported()) return setState(iosDevice && !isStandalone() ? 'ios' : 'unsupported');
      if (Notification.permission === 'denied') return setState('denied');
      try {
        const sub = await currentSubscription();
        if (stale()) return;
        if (!sub || Notification.permission !== 'granted' || !sameKey(sub.options?.applicationServerKey, urlBase64ToUint8Array(VAPID_KEY))) {
          return setState('off');
        }
        setState('on');
        const owner = readOwner();
        if (!owner || owner.endpoint !== sub.endpoint || owner.roll !== rollNo || Date.now() - owner.at > RESYNC_MS) {
          const res = await api('/api/push/subscribe', { subscription: sub.toJSON() });
          if (res.ok) writeOwner({ endpoint: sub.endpoint, roll: rollNo });
        }
      } catch {
        if (!stale()) setState('off');
      }
    },
    [rollNo],
  );

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const run = () => void check(() => cancelled);
    run();
    window.addEventListener(CHANGED, run);
    return () => {
      cancelled = true;
      window.removeEventListener(CHANGED, run);
    };
  }, [enabled, check]);

  async function turnOn() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      // Ask first, synchronously inside the click: Safari drops the prompt after an await.
      const permission = askPermission();
      const registering = navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
      // Awaited below; this only keeps an early return from leaving the rejection unhandled.
      registering.catch(() => undefined);
      const answer = await permission;
      if (answer === 'denied') return setState('denied');
      if (answer !== 'granted') return setMessage('Notifications weren’t allowed. Tap the button again whenever you’re ready.');
      await registering;
      const reg = await navigator.serviceWorker.ready;
      const key = urlBase64ToUint8Array(VAPID_KEY);
      let sub = await reg.pushManager.getSubscription();
      if (sub && !sameKey(sub.options?.applicationServerKey, key)) {
        await sub.unsubscribe();
        sub = null;
      }
      sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const res = await api('/api/push/subscribe', { subscription: sub.toJSON() });
      if (!res.ok) return setError(res.error);
      writeOwner({ endpoint: sub.endpoint, roll: rollNo });
      setState('on');
    } catch {
      if ('Notification' in window && Notification.permission === 'denied') setState('denied');
      else setError('This browser couldn’t set up notifications. Please try again in a moment.');
    } finally {
      setBusy(false);
      window.dispatchEvent(new Event(CHANGED));
    }
  }

  async function turnOff() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const sub = await currentSubscription();
      if (sub) {
        const res = await api('/api/push/unsubscribe', { endpoint: sub.endpoint });
        // Offline: keep it on rather than claim "off". Other failures are fine — once the browser
        // drops the subscription, the server prunes the dead endpoint on its next send.
        if (!res.ok && res.status === 0) return setError(res.error);
        await sub.unsubscribe().catch(() => false);
      }
      writeOwner(null);
      setState('off');
      setMessage('Notifications are off for this device.');
    } catch {
      setError('Couldn’t turn notifications off. Please try again.');
    } finally {
      setBusy(false);
      window.dispatchEvent(new Event(CHANGED));
    }
  }

  return { state, ios, busy, message, error, turnOn, turnOff };
}
