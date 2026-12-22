import { z } from 'zod';
import { sha256 } from '@/lib/crypto';
import { bearerKey, HttpError, ok, readJson, route } from '@/lib/http';
import { enforce } from '@/lib/rate-limit';
import { getTimetableConfig, ingestWorkbook, relayHeartbeat, verifyRelayKey } from '@/lib/timetable/service';
import { SourceError } from '@/lib/timetable/source';
import { looksLikeXlsx } from '@/lib/xlsx';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_BASE64 = 21_000_000;

const body = z.object({
  fileName: z.string().max(255).optional(),
  modifiedAt: z.iso.datetime({ offset: true }).optional(),
  data: z.base64('data must be base64.').max(MAX_BASE64).optional(),
});

/** One spelling of each instant, so heartbeats compare equal to the copy we stored. */
function normaliseTime(value: string | undefined): string | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

/**
 * Called by the Google Apps Script relay in the admin's Google account (server to server, so no
 * Origin header and no cookies). Without `data` it is a heartbeat: we answer whether we need the file.
 */
export const POST = route(async (req) => {
  const key = bearerKey(req);
  if (!(await verifyRelayKey(key))) {
    throw new HttpError(401, 'Unknown relay key. Generate a new setup script in /admin/timetable and paste it into Apps Script.', 'unauthorized');
  }
  await enforce(`relay:${sha256(key!).slice(0, 12)}`, 240, 3600, 'The relay is sending too often.');
  if ((await getTimetableConfig()).mode !== 'relay') {
    throw new HttpError(409, 'The site is not in relay mode — switch the timetable source to the Apps Script relay in /admin/timetable.', 'relay_off');
  }
  const { fileName, modifiedAt, data } = await readJson(req, body, { bytes: MAX_BASE64 + 4096, message: 'The timetable file is larger than 15 MB.' });
  const modified = normaliseTime(modifiedAt);

  if (data === undefined) return ok({ ok: true, needFile: !(await relayHeartbeat(modified)) });

  const bytes = Buffer.from(data, 'base64');
  if (bytes.length > MAX_BYTES) throw new HttpError(422, 'The timetable file is larger than 15 MB.', 'too_large');
  if (!looksLikeXlsx(bytes)) throw new HttpError(422, 'The file the relay sent is not an Excel (.xlsx) workbook.', 'not_xlsx');
  try {
    const state = await ingestWorkbook('relay', { bytes, fileName: fileName ?? null, modifiedAt: modified, via: 'Apps Script relay' });
    const parsed = state.status === 'ok' || state.status === 'stale' ? state.data : null;
    return ok({ ok: true, needFile: false, sessions: parsed?.sessions.length ?? 0, detected: parsed?.detection.ok ?? false });
  } catch (err) {
    throw err instanceof SourceError ? new HttpError(422, err.message, err.code) : err;
  }
});
