import 'server-only';
import { query, queryOne } from '../db';
import { newId } from '../crypto';
import { FUN_REACTIONS, displayName, type FunLane, type FunMime, type FunReaction, type FunStatus } from './model';

export type ReactionCounts = Record<FunReaction, number>;

export interface FunPost {
  id: string;
  lane: FunLane;
  rollNo: string;
  /** "Aarav M." — what students see. */
  name: string;
  caption: string | null;
  width: number;
  height: number;
  status: FunStatus;
  createdAt: string;
  counts: ReactionCounts;
  /** The viewer's own reactions on this post. */
  mine: FunReaction[];
}

export interface FunQueueItem extends FunPost {
  fullName: string;
  bytes: number;
}

type Row = {
  id: string;
  lane: FunLane;
  roll_no: string;
  student_name: string | null;
  caption: string | null;
  width: number;
  height: number;
  bytes: number;
  status: FunStatus;
  created_at: Date;
  laugh: number | string;
  fire: number | string;
  skull: number | string;
  mine: string | null;
};

/** Columns for a post with its reaction counts and (for $1 = viewer roll) the viewer's own reactions. */
const SELECT = `
  SELECT p.id, p.lane, p.roll_no, s.name AS student_name, p.caption, p.width, p.height, p.bytes, p.status, p.created_at,
         COUNT(r.kind) FILTER (WHERE r.kind = 'laugh') AS laugh,
         COUNT(r.kind) FILTER (WHERE r.kind = 'fire') AS fire,
         COUNT(r.kind) FILTER (WHERE r.kind = 'skull') AS skull,
         STRING_AGG(r.kind, ',') FILTER (WHERE r.roll_no = $1) AS mine
    FROM fun_posts p
    LEFT JOIN students s ON s.roll_no = p.roll_no
    LEFT JOIN fun_reactions r ON r.post_id = p.id`;
const GROUP = 'GROUP BY p.id, s.name';

function toPost(r: Row): FunQueueItem {
  const fullName = r.student_name ?? r.roll_no;
  return {
    id: r.id,
    lane: r.lane,
    rollNo: r.roll_no,
    name: displayName(fullName),
    fullName,
    caption: r.caption,
    width: Number(r.width),
    height: Number(r.height),
    bytes: Number(r.bytes),
    status: r.status,
    createdAt: new Date(r.created_at).toISOString(),
    counts: { laugh: Number(r.laugh), fire: Number(r.fire), skull: Number(r.skull) },
    mine: (r.mine ? r.mine.split(',') : []).filter((k): k is FunReaction => FUN_REACTIONS.some((x) => x.id === k)),
  };
}

const publicPost = ({ fullName: _f, bytes: _b, ...p }: FunQueueItem): FunPost => p;

export async function postsInLastDay(rollNo: string): Promise<number> {
  const row = await queryOne<{ n: number | string }>(
    `SELECT COUNT(*) AS n FROM fun_posts WHERE roll_no = $1 AND created_at > now() - interval '24 hours'`,
    [rollNo],
  );
  return Number(row?.n ?? 0);
}

export async function createPost(
  rollNo: string,
  lane: FunLane,
  caption: string | null,
  img: { mime: FunMime; width: number; height: number; bytes: Uint8Array },
): Promise<string> {
  const id = newId();
  await query(
    `INSERT INTO fun_posts (id, lane, roll_no, caption, mime, image, width, height, bytes) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [id, lane, rollNo, caption, img.mime, Buffer.from(img.bytes), img.width, img.height, img.bytes.length],
  );
  return id;
}

/** Live posts in a lane. "top" ranks by 😂 given in the last 7 days, then newest. */
export async function listLane(
  lane: FunLane,
  viewer: string,
  opts: { sort?: 'new' | 'top'; limit?: number; offset?: number } = {},
): Promise<FunPost[]> {
  const limit = Math.min(Math.max(opts.limit ?? 12, 1), 50);
  const offset = Math.max(opts.offset ?? 0, 0);
  const order =
    opts.sort === 'top'
      ? `ORDER BY COUNT(r.kind) FILTER (WHERE r.kind = 'laugh' AND r.created_at > now() - interval '7 days') DESC, p.created_at DESC, p.id`
      : 'ORDER BY p.created_at DESC, p.id';
  const rows = await query<Row>(`${SELECT} WHERE p.status = 'live' AND p.lane = $2 ${GROUP} ${order} LIMIT $3 OFFSET $4`, [
    viewer,
    lane,
    limit,
    offset,
  ]);
  return rows.map((r) => publicPost(toPost(r)));
}

export async function countLive(lane: FunLane): Promise<number> {
  const row = await queryOne<{ n: number | string }>(`SELECT COUNT(*) AS n FROM fun_posts WHERE status = 'live' AND lane = $1`, [lane]);
  return Number(row?.n ?? 0);
}

/** The student's own posts that aren't live yet (waiting or declined), newest first. */
export async function listMine(rollNo: string): Promise<FunPost[]> {
  const rows = await query<Row>(
    `${SELECT} WHERE p.roll_no = $1 AND p.status <> 'live' AND p.created_at > now() - interval '14 days' ${GROUP} ORDER BY p.created_at DESC LIMIT 20`,
    [rollNo],
  );
  return rows.map((r) => publicPost(toPost(r)));
}

/** Waiting for the admin, oldest first. */
export async function listQueue(): Promise<FunQueueItem[]> {
  const rows = await query<Row>(`${SELECT} WHERE p.status = 'pending' ${GROUP} ORDER BY p.created_at, p.id`, ['']);
  return rows.map(toPost);
}

export async function listLiveForAdmin(limit = 60): Promise<FunQueueItem[]> {
  const rows = await query<Row>(`${SELECT} WHERE p.status = 'live' ${GROUP} ORDER BY p.reviewed_at DESC NULLS LAST, p.created_at DESC LIMIT $2`, ['', limit]);
  return rows.map(toPost);
}

export async function pendingCount(): Promise<number> {
  const row = await queryOne<{ n: number | string }>(`SELECT COUNT(*) AS n FROM fun_posts WHERE status = 'pending'`);
  return Number(row?.n ?? 0);
}

/**
 * Approves (optionally moving a meme to the other meme lane) or declines a waiting post. A declined
 * post's image is dropped straight away. Returns the post as it was, or null if it wasn't waiting.
 */
export async function reviewPost(id: string, action: 'approve' | 'decline', lane?: FunLane): Promise<{ rollNo: string; caption: string | null } | null> {
  const row =
    action === 'approve'
      ? await queryOne<{ roll_no: string; caption: string | null }>(
          `UPDATE fun_posts SET status = 'live', reviewed_at = now(),
                  lane = CASE WHEN $2::text IS NOT NULL AND lane <> 'sticker' AND $2::text <> 'sticker' THEN $2::text ELSE lane END
            WHERE id = $1 AND status = 'pending' RETURNING roll_no, caption`,
          [id, lane ?? null],
        )
      : await queryOne<{ roll_no: string; caption: string | null }>(
          `UPDATE fun_posts SET status = 'declined', image = NULL, reviewed_at = now() WHERE id = $1 AND status = 'pending' RETURNING roll_no, caption`,
          [id],
        );
  return row ? { rollNo: row.roll_no, caption: row.caption } : null;
}

/** Deletes a post (and its reactions). With byRoll, only that student's own post. */
export async function deletePost(id: string, byRoll?: string): Promise<boolean> {
  const rows = byRoll
    ? await query(`DELETE FROM fun_posts WHERE id = $1 AND roll_no = $2 RETURNING id`, [id, byRoll])
    : await query(`DELETE FROM fun_posts WHERE id = $1 RETURNING id`, [id]);
  return rows.length > 0;
}

/** Turns one of the viewer's reactions on or off. Only live posts take reactions; null otherwise. */
export async function toggleReaction(id: string, rollNo: string, kind: FunReaction): Promise<{ counts: ReactionCounts; mine: FunReaction[] } | null> {
  const live = await queryOne(`SELECT 1 FROM fun_posts WHERE id = $1 AND status = 'live'`, [id]);
  if (!live) return null;
  const removed = await query(`DELETE FROM fun_reactions WHERE post_id = $1 AND roll_no = $2 AND kind = $3 RETURNING kind`, [id, rollNo, kind]);
  if (removed.length === 0) {
    await query(`INSERT INTO fun_reactions (post_id, roll_no, kind) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [id, rollNo, kind]);
  }
  const row = await queryOne<Row>(`${SELECT} WHERE p.id = $2 ${GROUP}`, [rollNo, id]);
  if (!row) return null;
  const post = toPost(row);
  return { counts: post.counts, mine: post.mine };
}

/** A post's image: live ones for anyone signed in, waiting ones only for the poster or the admin. */
export async function postImage(id: string, viewer: { rollNo: string | null; admin: boolean }): Promise<{ mime: string; image: Uint8Array; live: boolean } | null> {
  const row = await queryOne<{ mime: string; image: Uint8Array | null; status: FunStatus; roll_no: string }>(
    `SELECT mime, image, status, roll_no FROM fun_posts WHERE id = $1`,
    [id],
  );
  if (!row?.image) return null;
  const live = row.status === 'live';
  const allowed = live ? Boolean(viewer.rollNo) || viewer.admin : viewer.admin || (row.status === 'pending' && row.roll_no === viewer.rollNo);
  return allowed ? { mime: row.mime, image: new Uint8Array(row.image), live } : null;
}

export async function storageUsed(): Promise<{ bytes: number; live: number; pending: number }> {
  const row = await queryOne<{ bytes: number | string | null; live: number | string; pending: number | string }>(
    `SELECT COALESCE(SUM(bytes) FILTER (WHERE image IS NOT NULL), 0) AS bytes,
            COUNT(*) FILTER (WHERE status = 'live') AS live,
            COUNT(*) FILTER (WHERE status = 'pending') AS pending
       FROM fun_posts`,
  );
  return { bytes: Number(row?.bytes ?? 0), live: Number(row?.live ?? 0), pending: Number(row?.pending ?? 0) };
}
