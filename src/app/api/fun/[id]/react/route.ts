import { z } from 'zod';
import { HttpError, ok, readJson, requireStudent, route } from '@/lib/http';
import { enforce } from '@/lib/rate-limit';
import { toggleReaction } from '@/lib/fun/repo';

const body = z.object({ kind: z.enum(['laugh', 'fire', 'skull']) });

/** Turns one of the student's 😂🔥💀 on or off for a live post. */
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const student = await requireStudent();
  await enforce(`fun-react:${student.rollNo}`, 240, 600);
  const { kind } = await readJson(req, body);
  const result = await toggleReaction((await params).id, student.rollNo, kind);
  if (!result) throw new HttpError(404, 'That post isn’t on the wall any more.', 'not_found');
  return ok(result);
});
