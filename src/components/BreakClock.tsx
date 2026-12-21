'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

const MAX_TIMEOUT = 2 ** 31 - 1;

/**
 * Reloads the page when the break starts or ends, so a tab left open changes too (layouts don't run
 * again on in-site navigation). Counts from the server's clock, so a wrong device clock can't cause a
 * reload loop. `closed` also clears saved offline pages: they are last term's.
 */
export function BreakClock({ inMs, closed = false }: { inMs: number; closed?: boolean }) {
  const pathname = usePathname();
  const [at] = useState(() => Date.now() + inMs);

  useEffect(() => {
    if (closed) navigator.serviceWorker?.controller?.postMessage({ type: 'clear-offline' });
  }, [closed]);

  useEffect(() => {
    const check = () => {
      if (Date.now() >= at) window.location.reload();
    };
    check();
    const timer = setTimeout(check, Math.min(Math.max(at - Date.now(), 0) + 1000, MAX_TIMEOUT));
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [at, pathname]);

  return null;
}
