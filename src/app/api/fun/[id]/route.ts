import { HttpError, ok, requireStudent, route } from '@/lib/http';
import { deletePost } from '@/lib/fun/repo';

/** A student deletes one of their own posts (waiting or live). */
export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const student = await requireStudent();
  if (!(await deletePost((await params).id, student.rollNo))) throw new HttpError(404, 'That post is already gone.', 'not_found');
  return ok({ deleted: true });
});
