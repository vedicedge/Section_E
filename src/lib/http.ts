import 'server-only';
import { NextResponse } from 'next/server';
import { ZodError, type ZodType } from 'zod';
import { isAdmin, getStudent, type StudentSession } from './session';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = 'error',
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, { ...init, headers: { 'Cache-Control': 'no-store', ...init?.headers } });
}

export function fail(status: number, message: string, code = 'error', extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: { code, message, ...extra } }, { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * Rejects cross-site state-changing requests (defence in depth on top of SameSite=Lax cookies).
 */
export function assertSameOrigin(req: Request) {
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') {
    throw new HttpError(403, 'Cross-site request blocked.', 'cross_site');
  }
  const origin = req.headers.get('origin');
  if (!origin) return;
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new HttpError(403, 'Bad origin.', 'cross_site');
  }
  if (!host || originHost !== host) throw new HttpError(403, 'Cross-site request blocked.', 'cross_site');
}

/** The request's JSON, checked against `schema`. `limit` refuses a body that says it is larger, before reading it. */
export async function readJson<T>(req: Request, schema: ZodType<T>, limit?: { bytes: number; message: string }): Promise<T> {
  if (limit) assertSize(req, limit.bytes, limit.message);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError(400, 'Request body must be JSON.', 'bad_json');
  }
  return schema.parse(body);
}

/** Refuses a request that says it is larger than `bytes`, before reading it. */
export function assertSize(req: Request, bytes: number, message: string) {
  if (Number(req.headers.get('content-length') ?? 0) > bytes) throw new HttpError(413, message, 'too_large');
}

/** A form's plain fields (its files left out), ready for a schema. */
export function textFields(form: FormData): Record<string, FormDataEntryValue> {
  return Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string'));
}

/** The key a script sends as `Authorization: Bearer …`, or null. */
export function bearerKey(req: Request): string | null {
  return /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1] ?? null;
}

/**
 * The site's public address: NEXT_PUBLIC_SITE_URL, else the production domain Vercel provides
 * (so links never point at a one-off preview address), else the host the request came to.
 */
export function siteOrigin(req: Request): string {
  return publicOrigin(req.headers) ?? new URL(req.url).origin;
}

/**
 * The same address for server components, which have headers but no Request. Configured values
 * win, so on Vercel the request's Host / X-Forwarded-Host headers are only used in local dev.
 */
export function publicOrigin(h: Pick<Headers, 'get'>): string | null {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (production) return `https://${production.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
  const host = (h.get('x-forwarded-host') ?? h.get('host'))?.split(',')[0]?.trim();
  if (!host) return null;
  const local = /^(localhost|127\.|\[::1\])/.test(host);
  const proto = h.get('x-forwarded-proto')?.split(',')[0]?.trim() || (local ? 'http' : 'https');
  return `${proto}://${host}`;
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0]!.trim();
  return req.headers.get('x-real-ip') ?? 'unknown';
}

export async function requireAdmin() {
  if (!(await isAdmin())) throw new HttpError(401, 'Admin sign-in required.', 'unauthorized');
}

export async function requireStudent(): Promise<StudentSession> {
  const student = await getStudent();
  if (!student) throw new HttpError(401, 'Please register with your roll number first.', 'unregistered');
  return student;
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/** Wraps a route handler: same-origin check for writes + uniform error responses. */
export function route<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') assertSameOrigin(req);
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof HttpError) return fail(err.status, err.message, err.code, err.extra);
      if (err instanceof ZodError) {
        const first = err.issues[0];
        const where = first?.path.length ? `${first.path.join('.')}: ` : '';
        return fail(422, `${where}${first?.message ?? 'Invalid input.'}`, 'invalid', { issues: err.issues });
      }
      console.error('[section-e] unhandled route error', err);
      return fail(500, 'Something went wrong on our side. Please try again.', 'internal');
    }
  };
}

/** The `[id]` part of a route's address. */
export type IdContext = { params: Promise<{ id: string }> };

/** A DELETE handler for one of the admin's lists: `remove` is given the id in the address. */
export function adminDelete(remove: (id: string) => Promise<unknown>) {
  return route<IdContext>(async (_req, { params }) => {
    await requireAdmin();
    await remove((await params).id);
    return ok({ deleted: true });
  });
}
