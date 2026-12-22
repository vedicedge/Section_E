import 'server-only';
import { cache as oncePerPage } from 'react';
import { env } from '../env';
import { safeEqual, sha256 } from '../crypto';
import { queryOne } from '../db';
import { getSetting, patchSetting, readSetting, setSetting } from '../settings';
import type { Grid } from '../grid';
import { readWorkbook } from '../xlsx';
import { describeSource, downloadSource, parseSourceUrl, SourceError } from './source';
import { parseTimetable, PARSER_VERSION, type ParsedTimetable, type Session } from './parse';
import { relayNeedsFile } from './relay-policy';

/**
 * The timetable, from one of three sources:
 *  - link   — a public share link the server downloads itself (at most once per TTL);
 *  - relay  — a small Google Apps Script running in the admin's own Google account pushes the
 *             workbook here (for sheets restricted to specific email IDs);
 *  - upload — the admin uploads the .xlsx by hand whenever it changes.
 * Whatever the source, the parsed copy is cached in Postgres and shared by every visitor. If a
 * source goes quiet or fails, the last good copy is served and clearly marked as stale.
 */

export type TimetableMode = 'link' | 'relay' | 'upload';

export interface TimetableConfig {
  /** When false the timetable is hidden everywhere and homework uses fixed dates only. */
  enabled: boolean;
  mode: TimetableMode;
  url: string | null;
  section: string;
  /** sha256 of the relay key the Apps Script sends; the key itself is only shown once. */
  relayKeyHash: string | null;
}

export interface Change {
  key: string;
  date: string | null;
  day: string | null;
  start: string | null;
  before: string | null;
  after: string | null;
  detectedAt: string;
}

/** What the sheet says, without the grid itself, which only the page showing it needs (see getTimetableSheets). */
type TimetableData = Omit<ParsedTimetable, 'sheets'>;

/**
 * The saved copy. Next to these fields the database also holds `data.sheets` (the grid) and, for relay
 * and upload copies, `raw` (the workbook in base64, so a parser upgrade can read it again).
 */
interface CacheRecord {
  /** Which source produced this copy: the link URL, 'relay' or 'upload'. */
  sourceKey: string;
  hash: string;
  parserVersion: number;
  /** Section letter the copy was parsed for — a change re-parses it. */
  section?: string;
  fileName: string | null;
  via: string;
  checkedAt: string; // last time the source confirmed this copy (download, relay heartbeat, upload)
  contentChangedAt: string; // when the content hash last changed
  sourceModifiedAt: string | null; // as reported by the source (Drive / Apps Script / Last-Modified)
  /** When the source last delivered the whole workbook (download, relay push, upload), changed or not. */
  receivedAt?: string;
  data: TimetableData;
  changes: Change[];
  lastError: { code: string; message: string; at: string } | null;
}

export interface TimetableError {
  code: string;
  message: string;
}

export type TimetableState =
  | { status: 'disabled' }
  | { status: 'unconfigured' }
  | { status: 'pending'; mode: TimetableMode }
  | { status: 'error'; error: TimetableError; source: string; mode: TimetableMode }
  | {
      status: 'ok' | 'stale';
      mode: TimetableMode;
      source: string;
      fileName: string | null;
      via: string;
      checkedAt: string;
      contentChangedAt: string;
      sourceModifiedAt: string | null;
      data: TimetableData;
      changes: Change[];
      error?: TimetableError;
    };

const CONFIG_KEY = 'timetable.config';
const CACHE_KEY = 'timetable.cache';
const CHANGE_WINDOW_MS = 72 * 3600 * 1000;
/** The relay script runs every 2 hours (Apps Script can only repeat every 1/2/4/6/8/12 h); after this long without a heartbeat (two missed runs plus slack) the copy is flagged. */
export const RELAY_QUIET_MS = 5 * 3600 * 1000;

/* ------------------------------------------------------------------ config */

function toConfig(saved: Partial<TimetableConfig> | null): TimetableConfig {
  return {
    enabled: saved?.enabled ?? true,
    mode: saved?.mode ?? 'link',
    url: saved?.url ?? env.timetableUrl,
    section: (saved?.section || env.timetableSection).toUpperCase(),
    relayKeyHash: saved?.relayKeyHash ?? null,
  };
}

export async function getTimetableConfig(): Promise<TimetableConfig> {
  return toConfig(await getSetting(CONFIG_KEY));
}

export async function saveTimetableConfig(patch: Partial<TimetableConfig>) {
  await patchSetting(CONFIG_KEY, patch);
}

/**
 * Relay and upload copies come from a sheet shared only with specific accounts, so the site shows
 * them to registered students only. A public share link is public anyway.
 */
export function membersOnly(mode: TimetableMode): boolean {
  return mode !== 'link';
}

/** True when the timetable feature is switched on (cheap; no download). */
export async function isTimetableEnabled(): Promise<boolean> {
  return (await getTimetableConfig()).enabled;
}

function sourceKeyOf(config: TimetableConfig): string | null {
  if (config.mode === 'link') return config.url || null;
  return config.mode;
}

function describeKey(sourceKey: string): string {
  if (sourceKey === 'relay') return 'Google Apps Script relay';
  if (sourceKey === 'upload') return 'Uploaded workbook';
  try {
    return describeSource(parseSourceUrl(sourceKey));
  } catch {
    return 'custom link';
  }
}

/** Creates a new relay key, stores only its hash, and returns the key once. */
export async function rotateRelayKey(): Promise<string> {
  const key = `se_${crypto.randomUUID().replace(/-/g, '')}${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  await saveTimetableConfig({ relayKeyHash: sha256(key) });
  return key;
}

export async function verifyRelayKey(presented: string | null): Promise<boolean> {
  if (!presented) return false;
  const { relayKeyHash } = await getTimetableConfig();
  return Boolean(relayKeyHash && safeEqual(sha256(presented), relayKeyHash));
}

/* ------------------------------------------------------------------- cache */

function diff(prev: Session[], next: Session[], at: string): Change[] {
  const before = new Map<string, string[]>();
  for (const s of prev) before.set(s.key, [...(before.get(s.key) ?? []), s.text]);
  const after = new Map<string, string[]>();
  for (const s of next) after.set(s.key, [...(after.get(s.key) ?? []), s.text]);
  const meta = new Map<string, Session>();
  for (const s of [...prev, ...next]) meta.set(s.key, s);

  const changes: Change[] = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const a = (before.get(key) ?? []).join(' · ');
    const b = (after.get(key) ?? []).join(' · ');
    if (a === b) continue;
    const s = meta.get(key)!;
    changes.push({ key, date: s.date, day: s.day, start: s.start, before: a || null, after: b || null, detectedAt: at });
  }
  return changes;
}

function toState(cache: CacheRecord, mode: TimetableMode, status: 'ok' | 'stale', error?: TimetableError): TimetableState {
  const cutoff = Date.now() - CHANGE_WINDOW_MS;
  return {
    status,
    mode,
    source: describeKey(cache.sourceKey),
    fileName: cache.fileName,
    via: cache.via,
    checkedAt: cache.checkedAt,
    contentChangedAt: cache.contentChangedAt,
    sourceModifiedAt: cache.sourceModifiedAt,
    data: cache.data,
    changes: cache.changes.filter((c) => Date.parse(c.detectedAt) > cutoff),
    ...(error ? { error } : {}),
  };
}

/** The saved copy without its two large parts, the grid and the workbook: every page with a class on it reads this. */
async function readCache(): Promise<CacheRecord | null> {
  const row = await queryOne<{ value: CacheRecord & { sourceUrl?: string } }>(`SELECT (value - 'raw') #- '{data,sheets}' AS value FROM app_settings WHERE key = $1`, [CACHE_KEY]);
  const cache = row?.value;
  if (!cache) return null;
  // Copies saved before source modes existed used `sourceUrl`.
  if (!cache.sourceKey && cache.sourceUrl) cache.sourceKey = cache.sourceUrl;
  return cache;
}

async function readWorkbookCopy(): Promise<Buffer | null> {
  const row = await queryOne<{ raw: string | null }>(`SELECT value->>'raw' AS raw FROM app_settings WHERE key = $1`, [CACHE_KEY]);
  return row?.raw ? Buffer.from(row.raw, 'base64') : null;
}

/** The official sheet cell by cell, as last saved. */
export async function getTimetableSheets(): Promise<Grid[]> {
  const row = await queryOne<{ sheets: Grid[] | null }>(`SELECT value #> '{data,sheets}' AS sheets FROM app_settings WHERE key = $1`, [CACHE_KEY]);
  return row?.sheets ?? [];
}

export interface IncomingFile {
  bytes: Uint8Array;
  fileName: string | null;
  modifiedAt: string | null;
  via: string;
}

interface StoreOptions {
  /** Re-reading a stored copy isn't a sign of life from the source: keep its checkedAt. */
  reparse?: boolean;
  /** Checked just before saving; false leaves the cache alone (the admin switched source meanwhile). */
  canWrite?: () => Promise<boolean>;
}

/**
 * Stores a freshly obtained workbook: re-parses only when the content (or parser) changed, records
 * what changed for Section E since the previous copy, and keeps recent changes for 72 hours.
 */
async function store(
  sourceKey: string,
  file: IncomingFile,
  config: TimetableConfig,
  cache: CacheRecord | null,
  opts: StoreOptions = {},
): Promise<CacheRecord> {
  const now = new Date().toISOString();
  const buffer = Buffer.from(file.bytes);
  const hash = sha256(buffer);
  const canWrite = opts.canWrite ?? (async () => true);
  const previous = cache?.sourceKey === sourceKey ? cache : null;
  if (previous?.data && previous.hash === hash && previous.parserVersion === PARSER_VERSION && previous.section === config.section) {
    const patch = {
      checkedAt: now,
      receivedAt: now,
      sourceModifiedAt: file.modifiedAt ?? previous.sourceModifiedAt,
      lastError: null,
      via: file.via,
    };
    if (await canWrite()) await patchSetting(CACHE_KEY, patch);
    return { ...previous, ...patch };
  }

  const data = parseTimetable(await readWorkbook(buffer), { section: config.section });
  const contentChanged = previous?.hash !== hash;
  // Changes are only meaningful against a copy parsed for the same section.
  const comparable = previous?.section === config.section ? previous : null;
  const fresh = comparable?.data && contentChanged ? diff(comparable.data.sessions, data.sessions, now) : [];
  const freshKeys = new Set(fresh.map((c) => c.key));
  const carried = comparable?.changes.filter((c) => !freshKeys.has(c.key) && Date.parse(c.detectedAt) > Date.now() - CHANGE_WINDOW_MS) ?? [];
  const reparsed = opts.reparse ? cache : null;
  const next = {
    sourceKey,
    hash,
    parserVersion: PARSER_VERSION,
    section: config.section,
    fileName: file.fileName,
    via: file.via,
    checkedAt: reparsed ? reparsed.checkedAt : now,
    receivedAt: reparsed ? reparsed.receivedAt : now,
    contentChangedAt: previous && !contentChanged ? previous.contentChangedAt : now,
    sourceModifiedAt: file.modifiedAt,
    data,
    changes: [...fresh, ...carried],
    lastError: reparsed?.lastError ?? null,
    ...(sourceKey === 'relay' || sourceKey === 'upload' ? { raw: buffer.toString('base64') } : {}),
  };
  if (await canWrite()) await setSetting(CACHE_KEY, next);
  return next;
}

/** Relay / upload entry point: accept a workbook pushed to us. Throws on unreadable files. */
export async function ingestWorkbook(sourceKey: 'relay' | 'upload', file: IncomingFile): Promise<TimetableState> {
  const [config, cache] = await Promise.all([getTimetableConfig(), readCache()]);
  try {
    const next = await store(sourceKey, file, config, cache);
    return toState(next, sourceKey, 'ok');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'The workbook could not be read.';
    // Only flag the copy this source produced; a bad upload mustn't mark the relay's copy as failing.
    if (cache && cache.sourceKey === sourceKey) {
      await patchSetting(CACHE_KEY, { lastError: { code: 'parse', message, at: new Date().toISOString() } });
    }
    throw new SourceError('not_xlsx', message);
  }
}

/**
 * Relay heartbeat without a file. Returns true when our copy already matches the sheet's modified
 * time and the whole file was re-checked within the last 6 hours (nothing to send); false asks the
 * relay to send the workbook. The rule lives in relay-policy.ts.
 */
export async function relayHeartbeat(modifiedAt: string | null): Promise<boolean> {
  const [cache, { section }] = await Promise.all([readCache(), getTimetableConfig()]);
  if (!cache || relayNeedsFile(cache, modifiedAt, { parserVersion: PARSER_VERSION, section })) {
    return false;
  }
  await patchSetting(CACHE_KEY, { checkedAt: new Date().toISOString(), lastError: null });
  return true;
}

/* -------------------------------------------------------------- link mode */

let inflight: Promise<TimetableState> | null = null;

/**
 * A download can take a while; if the admin uploads a workbook or changes the link meanwhile,
 * the late result must not overwrite it.
 */
function stillLinkedTo(url: string) {
  return async () => {
    const config = toConfig(await readSetting(CONFIG_KEY));
    return config.enabled && config.mode === 'link' && config.url === url;
  };
}

async function refreshFromLink(config: TimetableConfig & { url: string }, cache: CacheRecord | null): Promise<TimetableState> {
  const now = new Date().toISOString();
  let source;
  try {
    source = parseSourceUrl(config.url);
  } catch (err) {
    return { status: 'error', mode: 'link', error: { code: 'invalid_url', message: (err as Error).message }, source: 'invalid link' };
  }
  try {
    const file = await downloadSource(source, env.googleApiKey);
    const next = await store(config.url, file, config, cache, { canWrite: stillLinkedTo(config.url) });
    return toState(next, 'link', 'ok');
  } catch (err) {
    const error =
      err instanceof SourceError
        ? { code: err.code, message: err.message }
        : { code: 'parse', message: err instanceof Error ? err.message : 'The timetable could not be read.' };
    console.error('[section-e] timetable refresh failed:', error.message);
    if (cache && cache.sourceKey === config.url && cache.data) {
      if (await stillLinkedTo(config.url)()) await patchSetting(CACHE_KEY, { lastError: { ...error, at: now } });
      return toState(cache, 'link', 'stale', error);
    }
    return { status: 'error', mode: 'link', error, source: describeSource(source) };
  }
}

/* ------------------------------------------------------------------ reads */

/** The timetable as visitors see it, worked out once per page however many parts of it ask. */
export const getTimetable = oncePerPage(() => loadTimetable(false));

/** The same, but a linked sheet is downloaded again even if our copy is recent. */
export const refreshTimetable = () => loadTimetable(true);

async function loadTimetable(force: boolean): Promise<TimetableState> {
  const [config, saved] = await Promise.all([getTimetableConfig(), readCache()]);
  let cache = saved;
  if (!config.enabled) return { status: 'disabled' };
  const key = sourceKeyOf(config);
  if (!key) return { status: 'unconfigured' };

  if (config.mode !== 'link') {
    if (!cache || cache.sourceKey !== key || !cache.data) return { status: 'pending', mode: config.mode };
    if (cache.parserVersion !== PARSER_VERSION || cache.section !== config.section) {
      // Parser upgraded or section changed since this copy arrived: re-read the stored workbook.
      const bytes = await readWorkbookCopy();
      const file = { fileName: cache.fileName, modifiedAt: cache.sourceModifiedAt, via: cache.via };
      if (bytes) cache = await store(key, { ...file, bytes }, config, cache, { reparse: true });
    }
    if (config.mode === 'relay' && Date.now() - Date.parse(cache.checkedAt) > RELAY_QUIET_MS) {
      return toState(cache, 'relay', 'stale', {
        code: 'relay_quiet',
        message: 'The Google Apps Script relay has not checked in recently, so this copy may be out of date.',
      });
    }
    return toState(cache, config.mode, 'ok', cache.lastError ? { code: cache.lastError.code, message: cache.lastError.message } : undefined);
  }

  const ttl = env.timetableTtlSeconds * 1000;
  const usable = cache && cache.sourceKey === key && cache.parserVersion === PARSER_VERSION && cache.section === config.section;
  if (usable && !force && Date.now() - Date.parse(cache!.checkedAt) < ttl) {
    return toState(cache!, 'link', 'ok');
  }
  if (!inflight) {
    inflight = refreshFromLink({ ...config, url: key }, cache).finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

export async function getTimetableDiagnostics() {
  const [config, cache] = await Promise.all([getTimetableConfig(), readCache()]);
  const key = sourceKeyOf(config);
  return {
    config: {
      enabled: config.enabled,
      mode: config.mode,
      url: config.url,
      section: config.section,
      hasRelayKey: Boolean(config.relayKeyHash),
    },
    cache: cache
      ? {
          kind: (cache.sourceKey === 'relay' || cache.sourceKey === 'upload' ? cache.sourceKey : 'link') as TimetableMode,
          source: describeKey(cache.sourceKey),
          fileName: cache.fileName,
          via: cache.via,
          checkedAt: cache.checkedAt,
          contentChangedAt: cache.contentChangedAt,
          sourceModifiedAt: cache.sourceModifiedAt,
          receivedAt: cache.receivedAt ?? null,
          detection: cache.data?.detection ?? null,
          warnings: cache.data?.warnings ?? [],
          sessions: cache.data?.sessions.length ?? 0,
          lastError: cache.lastError,
          sourceMatches: cache.sourceKey === key,
        }
      : null,
    hasApiKey: Boolean(env.googleApiKey),
    ttlSeconds: env.timetableTtlSeconds,
    relayQuietHours: RELAY_QUIET_MS / 3600_000,
  };
}

export type TimetableDiagnostics = Awaited<ReturnType<typeof getTimetableDiagnostics>>;
