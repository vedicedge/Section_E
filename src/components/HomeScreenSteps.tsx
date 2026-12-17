import styles from './ReminderToggle.module.css';

/** iPhone and iPad only allow notifications once the site is on the home screen. */
export function HomeScreenSteps() {
  return (
    <ol className={styles.steps}>
      <li>
        <span>
          Tap <strong>Share</strong> <ShareGlyph />
        </span>
      </li>
      <li>
        <span>
          Then <strong>Add to Home Screen</strong>.
        </span>
      </li>
      <li>
        <span>Open Section E from your home screen and turn notifications on.</span>
      </li>
    </ol>
  );
}

function ShareGlyph() {
  return (
    <svg className={styles.share} viewBox="0 0 20 24" fill="none" aria-hidden>
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 2 V14 M6 6 L10 2 L14 6" />
        <path d="M7 9.5 H4.5 V21.5 H15.5 V9.5 H13" />
      </g>
    </svg>
  );
}
