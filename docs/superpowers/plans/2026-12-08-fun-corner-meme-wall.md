# Fun corner: meme wall — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Members-only `/fun` page with three lanes (From Section E, Out of context, Stickers), student uploads that go live only after admin approval at `/admin/fun`, names on posts, 😂🔥💀 reactions and "Save for WhatsApp" stickers.

**Architecture:** Pure rules in `src/lib/fun/model.ts` (unit-tested), SQL in `src/lib/fun/repo.ts`, thin route handlers under `src/app/api/fun` and `src/app/api/admin/fun`, server pages plus small client components. Images are shrunk in the browser (canvas → WebP) and stored as BYTEA like posters.

**Tech Stack:** Next.js 16 App Router, React 19, Postgres/pglite, zod, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-08-fun-corner-meme-wall-design.md`

## Global Constraints

- Lanes: `section` ("From Section E"), `ooc` ("Out of context"), `sticker` ("Stickers").
- Status: `pending` → `live` | `declined`. Students never see others' pending/declined posts.
- Stored image ≤ 150 KB server-side (client aims ≤ 100 KB); types `image/webp`, `image/jpeg`, `image/png`, sniffed by magic bytes, not trusted from the browser.
- Sticker = exactly 512×512 WebP.
- Caption ≤ 140 chars, optional. 5 posts per student per rolling 24 h.
- Reactions: `laugh` 😂, `fire` 🔥, `skull` 💀; one of each per person per post (toggle).
- Display name: first name + last initial ("Aarav M."); single-word names shown as-is.
- Image URL `/api/fun/[id]/image`: members (or admin) only; `Cache-Control: private, max-age=31536000, immutable` for live posts, `private, no-store` otherwise.
- Admin buttons use in-page confirmation, never `window.confirm()`.
- Push only to the poster on approval; never to everyone.
- Student deletion removes their fun posts and reactions.

## Review Focus

1. A non-image file renamed `.webp` (or an SVG) — rejected with 422, nothing stored.
2. A student requesting another student's pending post image by id — 404.
3. Reacting to a pending/declined post or a deleted post — 404, no row written.
4. A 6th post within 24 h — 429 with a friendly message.
5. A sticker that isn't 512×512 (bypassing the client) — rejected.

Each line is pinned by a test in Task 1 (model) or Task 5 (e2e).

---

### Task 1: Rules (model)

**Files:** Create `src/lib/fun/model.ts`; Test `tests/unit/fun.test.ts`

**Produces:**
- `type FunLane = 'section' | 'ooc' | 'sticker'`; `FUN_LANES: { id: FunLane; label: string }[]`
- `type FunReaction = 'laugh' | 'fire' | 'skull'`; `FUN_REACTIONS: { id: FunReaction; emoji: string }[]`
- `MAX_IMAGE_BYTES = 150 * 1024`, `MAX_CAPTION = 140`, `DAILY_POST_LIMIT = 5`
- `sniffImage(bytes: Uint8Array): { mime: 'image/webp' | 'image/jpeg' | 'image/png'; width: number; height: number } | null` — reads magic bytes and dimensions (PNG IHDR; JPEG SOF0/SOF2; WebP VP8/VP8L/VP8X).
- `validateUpload(lane: FunLane, bytes: Uint8Array): { mime; width; height }` — throws `FunInputError(message)` for empty/too big/not an image/sticker not 512×512 webp.
- `cleanCaption(input: unknown): string | null`
- `displayName(full: string): string`

- [ ] Tests: sniff real tiny PNG/JPEG/WebP byte fixtures (built in the test) with dims; SVG text → null; oversized → error; sticker 300×300 → error "Stickers must be 512×512"; `displayName('Aarav Mehta') === 'Aarav M.'`, `displayName('gajanan shivaji rahane') === 'Gajanan R.'`, `displayName('Cher') === 'Cher'`; caption trimmed, collapsed whitespace, `''` → null, 141 chars → error.
- [ ] Run `npx vitest run tests/unit/fun.test.ts` → FAIL, implement, → PASS.

### Task 2: Data + repo

**Files:** Modify `src/lib/schema.ts` (append migration 15), `src/lib/students.ts` (delete cascade); Create `src/lib/fun/repo.ts`

Migration 15:
```sql
CREATE TABLE fun_posts (
  id TEXT PRIMARY KEY, lane TEXT NOT NULL CHECK (lane IN ('section','ooc','sticker')),
  roll_no TEXT NOT NULL, caption TEXT, mime TEXT NOT NULL, image BYTEA,
  width INTEGER NOT NULL, height INTEGER NOT NULL, bytes INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','live','declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), reviewed_at TIMESTAMPTZ);
CREATE INDEX fun_posts_lane_idx ON fun_posts (status, lane, created_at DESC);
CREATE INDEX fun_posts_roll_idx ON fun_posts (roll_no, created_at DESC);
CREATE TABLE fun_reactions (
  post_id TEXT NOT NULL REFERENCES fun_posts(id) ON DELETE CASCADE,
  roll_no TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('laugh','fire','skull')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (post_id, roll_no, kind));
```

**Produces (repo):**
- `interface FunPost { id; lane: FunLane; rollNo; name: string /* display */; caption: string|null; width; height; status; createdAt; counts: Record<FunReaction, number>; mine: FunReaction[] }`
- `createPost(rollNo, lane, caption, img: {mime,width,height,bytes: Uint8Array}): Promise<string>` — enforces `DAILY_POST_LIMIT` (counts posts in last 24 h) by throwing `HttpError(429)`.
- `listLane(lane, viewer: string, opts: { sort: 'new'|'top'; limit; offset }): Promise<FunPost[]>` (live only; `top` = laugh count in last 7 days of reactions, then newest).
- `listMine(rollNo): Promise<FunPost[]>` (pending + declined, last 20).
- `listQueue(): Promise<(FunPost & { fullName: string })[]>` (pending, oldest first), `listLiveForAdmin(limit)`.
- `reviewPost(id, action: 'approve'|'decline', lane?: FunLane): Promise<FunPost | null>` — decline sets `image = NULL`.
- `deletePost(id, byRoll?: string): Promise<boolean>` (student may delete only own).
- `toggleReaction(id, rollNo, kind): Promise<{ counts; mine } | null>` (null when not live).
- `postImage(id, viewer: { rollNo?: string; admin: boolean }): Promise<{ mime; image; live: boolean } | null>` — live to anyone signed in, pending only to its poster or admin.
- `storageUsed(): Promise<{ bytes: number; posts: number; pending: number }>`.

- [ ] Add migration, repo, students.ts deletes; `npx tsc --noEmit` passes.

### Task 3: API routes

**Files:** Create `src/app/api/fun/route.ts` (POST multipart `lane`, `caption`, `file`), `src/app/api/fun/[id]/route.ts` (DELETE own), `src/app/api/fun/[id]/react/route.ts` (POST `{kind}`), `src/app/api/fun/[id]/image/route.ts` (GET), `src/app/api/admin/fun/[id]/route.ts` (POST `{action:'approve'|'decline', lane?}`, DELETE take-down).

- Uses `route`, `requireStudent`, `requireAdmin`, `HttpError`; `FunInputError` → 422. Approve sends `sendPush([rollNo], { title: 'Your meme is live 🎉', body: caption ?? 'Approved for the Fun corner', url: '/fun' })` when push is configured; failures ignored.
- [ ] `npx tsc --noEmit` passes.

### Task 4: Pages

**Files:** Create `src/app/(main)/fun/page.tsx`, `src/app/(main)/fun/[lane]/page.tsx` (see all, `?sort=top`, 24 per page), `src/app/(main)/fun/PostCard.tsx`, `src/app/(main)/fun/Composer.tsx` (client: lane radio, caption, file → canvas encode: memes max 1280 px long side, quality steps 0.85→0.5 until ≤ 100 KB; stickers contain-fit on 512×512 transparent), `src/app/(main)/fun/fun.module.css`; `src/app/admin/(panel)/fun/page.tsx` + `FunAdmin.tsx`; Modify `src/components/nav.ts` (add `{ href: '/fun', label: 'Fun corner' }` after Posters), `src/app/admin/(panel)/AdminNav.tsx` (add "Fun corner"), admin overview (`src/app/admin/(panel)/page.tsx`: "N memes waiting" link when > 0), `public/sw.js` OFFLINE_PAGES add `/^\/fun$/`.

- Visitors without a session see the members-only teaser with "Register to see it" (same as /study).
- Lane rows scroll sideways with CSS scroll-snap; each lane has "See all →".
- Sticker cards: "Save for WhatsApp" → `navigator.share({ files })` when `canShare`, else download `section-e-sticker.webp`.
- [ ] `npx tsc --noEmit` passes; check header burger still fits (adjust breakpoint if links overflow).

### Task 5: e2e

**Files:** Modify `tests/e2e/app.spec.ts` (append one test, reuse `adminState`).

- [ ] Student (fixture 26PGDM902) posts a generated 600×400 PNG to "From Section E" with caption `meme-${stamp}` → sees "Sent to the admin for approval" and it in "Your posts", not on the wall.
- [ ] Second student context: image URL of the pending post → 404; SVG upload via `request.post('/api/fun')` → 422; sticker 300×300 PNG via API → 422.
- [ ] Admin approves at `/admin/fun` → student `/fun` shows the caption with the display name; 😂 toggles count 0→1→0.
- [ ] Student uploads a sticker (PNG) → admin approves → "Save for WhatsApp" link/button present on `/fun`.
- [ ] Admin takes the meme down → gone from `/fun`. Visitor `/fun` sees "Register to see it".
- [ ] Run full suite: `CHROMIUM_PATH=".../msedge.exe" npx playwright test` → all pass; `npx vitest run` all pass.
