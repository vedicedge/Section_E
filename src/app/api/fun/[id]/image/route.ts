import { getStudent, isAdmin } from '@/lib/session';
import { postImage } from '@/lib/fun/repo';

/**
 * A post's image. Members only: live posts for any signed-in student, waiting ones only for their
 * poster or the admin. A live image never changes, so the browser keeps it for a year.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [student, admin] = await Promise.all([getStudent(), isAdmin()]);
  const img = await postImage((await params).id, { rollNo: student?.rollNo ?? null, admin });
  if (!img) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  return new Response(Buffer.from(img.image), {
    headers: {
      'Content-Type': img.mime,
      'Cache-Control': img.live ? 'private, max-age=31536000, immutable' : 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
