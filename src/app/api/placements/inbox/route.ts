import { z } from 'zod';
import { sha256 } from '@/lib/crypto';
import { bearerKey, HttpError, ok, readJson, route } from '@/lib/http';
import { enforce } from '@/lib/rate-limit';
import { verifyInboxKey } from '@/lib/homework/inbox';
import { cancelTasks, ingestPlacementEmails, inviteTasks } from '@/lib/placements/repo';
import { sendPlacementReminders } from '@/lib/placements/reminders';
import { onBreak } from '@/lib/term-break-data';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const email = z.object({
  id: z.string().trim().min(1).max(200),
  threadUrl: z
    .string()
    .max(500)
    .refine((u) => u.startsWith('https://mail.google.com/'), 'threadUrl must be a Gmail link.')
    .nullable()
    .default(null),
  subject: z.string().max(500).default(''),
  receivedAt: z.iso.datetime({ offset: true }),
  body: z.string().max(20_000).default(''),
  attachments: z
    .array(z.object({ name: z.string().max(300), dataBase64: z.string().max(3_000_000) }))
    .max(5)
    .default([]),
});

const body = z.object({ emails: z.array(email).max(10) });

/**
 * Called every 30 minutes by the admin's Apps Script (same inbox key as the homework inbox).
 * Stores new placement emails as pending, sends any reminders that are due, and hands back the
 * calendar invites the script should create. An empty list is a check-in.
 */
export const POST = route(async (req) => {
  const key = bearerKey(req);
  if (!(await verifyInboxKey(key))) {
    throw new HttpError(401, 'Unknown inbox key. Generate a new setup script in Admin → Homework and paste it into Apps Script.', 'unauthorized');
  }
  await enforce(`placements-inbox:${sha256(key!).slice(0, 12)}`, 120, 3600, 'The placement inbox is sending too often.');
  const { emails } = await readJson(req, body, { bytes: 4_000_000, message: 'Send at most 10 emails at a time, 4 MB in all.' });
  const result = await ingestPlacementEmails(emails);
  const now = new Date();
  try {
    if (!(await onBreak(now))) await sendPlacementReminders(now);
  } catch (err) {
    console.error('Placement reminders failed:', err);
  }
  return ok({ ok: true, ...result, invites: await inviteTasks(now), cancels: await cancelTasks(now) });
});
