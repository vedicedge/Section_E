import 'server-only';
import { cache } from 'react';
import { json, query, queryOne } from './db';

/** The saved value as it is now. Use it when deciding what to write; pages use `getSetting`. */
export async function readSetting<T>(key: string): Promise<T | null> {
  const row = await queryOne<{ value: T }>('SELECT value FROM app_settings WHERE key = $1', [key]);
  return row?.value ?? null;
}

const settingOnce = cache((key: string) => readSetting<unknown>(key));

/** The same, read once while a page renders however many parts of it ask. (API routes always read afresh.) */
export function getSetting<T>(key: string): Promise<T | null> {
  return settingOnce(key) as Promise<T | null>;
}

export async function setSetting<T>(key: string, value: T) {
  await query(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, json(value)],
  );
}

/** Changes only the fields given, in one step, so two saves at the same moment can't undo each other. */
export async function patchSetting(key: string, patch: object) {
  await query(
    `INSERT INTO app_settings AS s (key, value, updated_at) VALUES ($1, $2::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = s.value || EXCLUDED.value, updated_at = now()`,
    [key, json(patch)],
  );
}
