import { z } from 'zod';
import { HttpError, ok, readJson, requireAdmin, route } from '@/lib/http';
import { breakProblem } from '@/lib/term-break';
import { saveTermBreak } from '@/lib/term-break-data';
import { fromLocalInput } from '@/lib/time';

const body = z.object({ on: z.boolean(), from: z.string().max(20), until: z.string().max(20) });

/** Saves the break between terms. Dates arrive as wall-clock times in the college's time zone. */
export const PUT = route(async (req) => {
  await requireAdmin();
  const input = await readJson(req, body);
  const next = { on: input.on, from: fromLocalInput(input.from) ?? '', until: fromLocalInput(input.until) ?? '' };
  const problem = breakProblem(next);
  if (problem) throw new HttpError(422, problem, 'invalid');
  await saveTermBreak(next);
  return ok(next);
});
