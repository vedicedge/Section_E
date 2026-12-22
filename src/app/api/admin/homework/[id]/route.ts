import { adminDelete, ok, readJson, requireAdmin, route, type IdContext } from '@/lib/http';
import { deleteHomework, updateHomework } from '@/lib/homework/repo';
import { homeworkItemSchema } from '@/lib/homework/schema';

export const PATCH = route<IdContext>(async (req, { params }) => {
  await requireAdmin();
  const { id } = await params;
  const input = await readJson(req, homeworkItemSchema);
  return ok({ item: await updateHomework(id, input) });
});

export const DELETE = adminDelete(deleteHomework);
