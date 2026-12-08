import { HttpError, ok, requireStudent, route } from '@/lib/http';
import { enforce } from '@/lib/rate-limit';
import { DAILY_POST_LIMIT, FunInputError, MAX_IMAGE_BYTES, cleanCaption, isFunLane, validateUpload } from '@/lib/fun/model';
import { createPost, postsInLastDay } from '@/lib/fun/repo';

/** A student posts a meme or sticker (multipart: lane, caption?, file). It waits for the admin's approval. */
export const POST = route(async (req) => {
  const student = await requireStudent();
  await enforce(`fun-post:${student.rollNo}`, 20, 3600, 'Slow down a little, then try again.');
  const form = await req.formData().catch(() => null);
  if (!form) throw new HttpError(400, 'Send the image as a file upload.', 'bad_form');
  const lane = form.get('lane');
  if (!isFunLane(lane)) throw new HttpError(422, 'Pick where it goes: From Section E, Out of context or Stickers.', 'invalid');
  const file = form.get('file');
  if (!(file instanceof File)) throw new HttpError(422, 'Choose an image to post.', 'invalid');
  if (file.size > MAX_IMAGE_BYTES) throw new HttpError(413, 'That image is too big. Try a smaller one.', 'too_large');
  if ((await postsInLastDay(student.rollNo)) >= DAILY_POST_LIMIT) {
    throw new HttpError(429, `You can post ${DAILY_POST_LIMIT} times a day. Come back tomorrow with the next one!`, 'daily_limit');
  }
  try {
    const caption = cleanCaption(form.get('caption'));
    const bytes = new Uint8Array(await file.arrayBuffer());
    const info = validateUpload(lane, bytes);
    const id = await createPost(student.rollNo, lane, caption, { ...info, bytes });
    return ok({ id, status: 'pending' as const });
  } catch (err) {
    if (err instanceof FunInputError) throw new HttpError(422, err.message, 'invalid');
    throw err;
  }
});
