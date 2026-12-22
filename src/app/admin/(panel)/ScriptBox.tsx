'use client';

import { useId, useRef, useState } from 'react';
import styles from '../admin.module.css';
import css from './timetable/timetable-admin.module.css';

/** Google Apps Script can only call a public https address. */
export const unreachable = (endpoint: string) => !endpoint.startsWith('https://') || /\/\/(localhost|127\.|\[::1\])/.test(endpoint);

/** A Google Apps Script setup script, shown once, to copy. Give it `key={script}` so a new script starts afresh. */
export function ScriptBox({ script }: { script: string }) {
  const labelId = useId();
  const [copied, setCopied] = useState<string | null>(null);
  const box = useRef<HTMLPreElement>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(script);
      setCopied('Copied.');
    } catch {
      box.current?.focus();
      if (box.current) window.getSelection()?.selectAllChildren(box.current);
      setCopied('Couldn’t copy automatically. The script is selected — press Ctrl+C (⌘C on a Mac).');
    }
  }

  return (
    <div className={css.scriptBox}>
      <div className={css.scriptBar}>
        <span className="label" id={labelId}>
          Setup script
        </span>
        <span className={styles.actions}>
          <span className={css.copied} aria-live="polite">
            {copied}
          </span>
          <button type="button" className={`btn btn--sm ${css.tap}`} onClick={copy}>
            Copy script
          </button>
        </span>
      </div>
      <pre ref={box} className={css.script} tabIndex={0} aria-labelledby={labelId}>
        <code>{script}</code>
      </pre>
    </div>
  );
}
