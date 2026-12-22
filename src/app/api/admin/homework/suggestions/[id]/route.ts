import { z } from 'zod';
import { ok, readJson, requireAdmin, route, type IdContext } from '@/lib/http';
import { claimSuggestion, linkSuggestion, releaseSuggestion } from '@/lib/homework/inbox';
import { createHomework } from '@/lib/homework/repo';
import { homeworkItemSchema } from '@/lib/homework/schema';
import { tryNotifyNewHomework } from '@/lib/notify';

export const maxDuration = 60;

const body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('add'), item: homeworkItemSchema, notify: z.boolean().default(false) }),
  z.object({ action: z.literal('dismiss') }),
]);

/** Adds a suggested deadline to Homework (as edited by the admin), or dismisses it. */
export const POST = route<IdContext>(async (req, { params }) => {
  await requireAdmin();
  const { id } = await params;
  const input = await readJson(req, body);

  if (input.action === 'dismiss') {
    await claimSuggestion(id, 'dismissed');
    return ok({ ok: true });
  }

  await claimSuggestion(id, 'added');
  let created;
  try {
    created = await createHomework([input.item]);
  } catch (err) {
    // Keep the suggestion in the queue so the admin can fix the details and try again.
    await releaseSuggestion(id);
    throw err;
  }
  await linkSuggestion(id, created[0]!.id);

  const sent = input.notify ? await tryNotifyNewHomework(created, 'The homework was added, but the notification could not be sent.') : { notified: null, notifyError: null };
  return ok({ created, ...sent });
});
