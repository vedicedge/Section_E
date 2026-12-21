import 'server-only';
import { cache } from 'react';
import { isAdmin } from './session';
import { getSetting, setSetting } from './settings';
import { breakPhase, FIRST_BREAK, parseBreak, type TermBreak } from './term-break';

const SETTING_KEY = 'term_break';

/** Only the live site has the first break built in, so local copies and tests never close by date. */
const builtIn = () => (process.env.VERCEL_ENV === 'production' ? FIRST_BREAK : null);

export async function readTermBreak(): Promise<TermBreak | null> {
  return parseBreak(await getSetting<unknown>(SETTING_KEY)) ?? builtIn();
}

export async function saveTermBreak(b: TermBreak) {
  await setSetting(SETTING_KEY, b);
}

/** Read once per request. If the database is unreachable, the built-in dates still apply. */
export const termBreak = cache(async (): Promise<TermBreak | null> => {
  try {
    return await readTermBreak();
  } catch (err) {
    console.error('[section-e] term break setting unavailable:', err instanceof Error ? err.message : err);
    return builtIn();
  }
});

export async function onBreak(now = new Date()): Promise<boolean> {
  return breakPhase(await termBreak(), now) === 'active';
}

/** The break to show this visitor, or null. An admin sees the site itself, to check it before it reopens. */
export async function breakForVisitor(now = new Date()): Promise<TermBreak | null> {
  const b = await termBreak();
  return breakPhase(b, now) === 'active' && !(await isAdmin()) ? b : null;
}
