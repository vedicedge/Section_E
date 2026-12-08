import { z } from 'zod';
import { HttpError, ok, readJson, requireAdmin, route } from '@/lib/http';
import { pushConfigured, sendPush } from '@/lib/push';
import { deletePost, reviewPost } from '@/lib/fun/repo';

type Ctx = { params: Promise<{ id: string }> };
const body = z.object({ action: z.enum(['approve', 'decline']), lane: z.enum(['section', 'ooc']).optional() });

/** Approves (optionally into the other meme lane) or declines a waiting post. The poster gets a push when approved. */
export const POST = route<Ctx>(async (req, { params }) => {
  await requireAdmin();
  const { action, lane } = await readJson(req, body);
  const post = await reviewPost((await params).id, action, lane);
  if (!post) throw new HttpError(404, 'That post was already reviewed or deleted.', 'not_found');
  if (action === 'approve' && pushConfigured()) {
    await sendPush([post.rollNo], {
      title: 'Your post is live in the Fun corner 🎉',
      body: post.caption ?? 'The section can see it now.',
      url: '/fun',
      tag: 'fun-approved',
    }).catch(() => null);
  }
  return ok({ status: action === 'approve' ? 'live' : 'declined' });
});

/** Takes a post down (live or waiting). */
export const DELETE = route<Ctx>(async (_req, { params }) => {
  await requireAdmin();
  if (!(await deletePost((await params).id))) throw new HttpError(404, 'That post is already gone.', 'not_found');
  return ok({ deleted: true });
});
