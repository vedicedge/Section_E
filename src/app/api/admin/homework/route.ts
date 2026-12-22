import { ok, readJson, requireAdmin, route } from '@/lib/http';
import { createHomework } from '@/lib/homework/repo';
import { tryNotifyNewHomework } from '@/lib/notify';
import { postHomeworkSchema } from '@/lib/homework/schema';

export const maxDuration = 60;

/** Posts one or more homework items (the admin's end-of-day board), optionally pinging students. */
export const POST = route(async (req) => {
  await requireAdmin();
  const { items, notify } = await readJson(req, postHomeworkSchema);
  const created = await createHomework(items);
  const sent = notify ? await tryNotifyNewHomework(created, 'The homework was posted, but the notification could not be sent.') : { notified: null, notifyError: null };
  return ok({ created, ...sent });
});
