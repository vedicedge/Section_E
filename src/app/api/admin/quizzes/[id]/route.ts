import { adminDelete, ok, readJson, requireAdmin, route, type IdContext } from '@/lib/http';
import { deleteQuiz, saveQuiz } from '@/lib/quizzes/repo';
import { quizInputSchema } from '@/lib/quizzes/schema';

export const PUT = route<IdContext>(async (req, { params }) => {
  await requireAdmin();
  const { id } = await params;
  const input = await readJson(req, quizInputSchema);
  await saveQuiz(id, input);
  return ok({ id });
});

export const DELETE = adminDelete(deleteQuiz);
