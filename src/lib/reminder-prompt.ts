/** How often the "Turn on notifications" pop-up may show on one device. Pure, so it can be tested. */

export const PROMPT_KEY = 'se.reminders.prompt';
export const PROMPT_LIMITS = { times: 3, everyMs: 7 * 24 * 60 * 60 * 1000 };

export interface PromptRecord {
  shown: number;
  /** When it last showed (ms). */
  at: number;
}

/** Reads what the device remembers; anything unreadable counts as never shown. */
export function readPromptRecord(raw: string | null): PromptRecord {
  try {
    const v = JSON.parse(raw ?? 'null');
    if (v && Number.isFinite(v.shown) && Number.isFinite(v.at)) return { shown: v.shown, at: v.at };
  } catch {
    // fall through
  }
  return { shown: 0, at: 0 };
}

export function mayPrompt(record: PromptRecord, now: number): boolean {
  if (record.shown >= PROMPT_LIMITS.times) return false;
  return record.shown === 0 || now - record.at >= PROMPT_LIMITS.everyMs;
}
