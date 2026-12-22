import { z } from 'zod';
import { sha256 } from '@/lib/crypto';
import { bearerKey, HttpError, ok, readJson, route } from '@/lib/http';
import { enforce } from '@/lib/rate-limit';
import { ingestEmails, verifyInboxKey } from '@/lib/homework/inbox';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const email = z.object({
  id: z.string().trim().min(1).max(200),
  // Shown to the admin as "Open email", so only Gmail links are accepted.
  threadUrl: z
    .string()
    .max(500)
    .refine((u) => u.startsWith('https://mail.google.com/'), 'threadUrl must be a Gmail link.')
    .nullable()
    .default(null),
  from: z.email().max(320),
  fromName: z.string().trim().max(200).default(''),
  subject: z.string().max(500).default(''),
  receivedAt: z.iso.datetime({ offset: true }),
  body: z.string().max(20_000).default(''),
});

const body = z.object({ emails: z.array(email).max(25) });

/**
 * Called every 30 minutes by the homework-inbox Apps Script in the admin's college mailbox
 * (server to server, so no cookies). An empty list is a check-in.
 */
export const POST = route(async (req) => {
  const key = bearerKey(req);
  if (!(await verifyInboxKey(key))) {
    throw new HttpError(401, 'Unknown inbox key. Generate a new setup script in Admin → Homework and paste it into Apps Script.', 'unauthorized');
  }
  await enforce(`inbox:${sha256(key!).slice(0, 12)}`, 120, 3600, 'The homework inbox is sending too often.');
  const { emails } = await readJson(req, body, { bytes: 1_000_000, message: 'Send at most 25 emails at a time.' });
  const result = await ingestEmails(emails);
  return ok({ ok: true, ...result });
});
