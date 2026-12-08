# Fun corner, part 1: the meme wall — design

Date: 8 Dec 2026 · Status: draft for the owner's approval · Branch: `claude/fun-corner`

## Why

The owner wants the site to feel like Section E's own hangout, not just a tool people check: a place where
the whole section laughs together about things that happened in class and takes stickers into the section's
WhatsApp groups. The drawing game (part 2) is parked until later; this document covers only the meme wall.

## Goals

- Any registered Section E student can post a meme or a sticker.
- Nothing is visible to students until the admin approves it.
- The page feels lively on first open: all three kinds of content are visible at once.
- Stickers can be saved and added to WhatsApp easily.

## Non-goals

- Comments or threads under posts (reactions only).
- Automatic cut-outs (stickers are uploaded ready-made).
- Google Drive storage (revisit only if storage ever runs short).
- Anything public: the corner is members-only like the rest of the student pages.
- The drawing game, polls, or a "meme of the week" award (possible later; "Top this week" makes it easy).

## Anti-goals (failure even if it works)

- A meme about a classmate or professor goes live without the admin seeing it first.
- The corner pushes the free database over its limits (storage or compute hours).
- Students get spammed with notifications about memes.

## Decisions (the owner's)

- **Who posts:** anyone in the section; the admin approves every post before it goes live.
- **Names:** each post shows who posted it.
- **Layout:** one page with three lanes you swipe sideways — **From Section E**, **Out of context**
  (any funny meme, not about class) and **Stickers** — each with "See all →" opening a full grid.
  (Picked from mockups: lanes over tabs.)
- **Stickers:** uploaded directly as ready-made cut-outs; same approval queue.
- **Storage:** in the site's own database, no Drive.

## Approaches considered

- **Images in Postgres (chosen).** Same pattern as event posters (`promotions.image BYTEA`). No new service.
  Images are shrunk on the phone first, so 500 posts a term is ~50 MB of the 0.5 GB free plan.
- **Google Drive folder.** No storage worry, but every upload needs a Google sign-in or an Apps Script relay,
  and sharing settings can break images. Rejected by the owner unless storage runs short.
- **Vercel Blob / other object storage.** Cleaner for images, but another account and key for the owner to
  keep, for no gain at this size. Not needed.

## Design

### Where it lives

- Student page **`/fun`** ("Fun corner"), members only, linked from the menu and footer. "See all" pages:
  `/fun/section`, `/fun/ooc`, `/fun/stickers` (or `/fun?lane=…` — builder's choice).
- Admin page **`/admin/fun`** (in AdminNav): the approval queue, the live posts, and storage used.

### Data (migration 15)

- `fun_posts`: `id`, `lane` (`section` | `ooc` | `sticker`), `roll_no` (poster), `caption` (optional,
  ≤ 140 chars), `mime`, `image BYTEA`, `width`, `height`, `bytes`, `status` (`pending` | `live` |
  `declined`), `created_at`, `reviewed_at`.
- `fun_reactions`: (`post_id`, `roll_no`, `kind` 😂 | 🔥 | 💀), primary key on all three, so each person
  gives each reaction at most once per post.
- Declined posts have their image deleted (row kept briefly so the poster sees "declined"; or delete the
  row — builder's call). When a student is deleted, their posts and reactions go too.

### Posting (students)

- "+ Post" on `/fun`: choose the lane, optional caption, choose an image.
- **Memes:** the browser resizes to max 1280 px on the long side and encodes WebP (JPEG fallback) aiming
  ≤ 100 KB; the server rejects anything over 150 KB or not an image.
- **Stickers:** the browser fits the image into a 512×512 transparent square and encodes WebP ≤ 100 KB
  (WhatsApp's limits for static stickers). PNG with transparency is the expected input.
- After posting: "Sent to the admin for approval." The student sees their own pending/declined posts in a
  small "Your posts" strip; others never see them.
- Limits: 5 posts per student per day; the server re-checks size, type and lane.

### Approving (admin)

- `/admin/fun` lists pending posts, newest first, each with the poster's name and roll, lane, caption and
  the image: **Approve** / **Decline** (in-page, no `confirm()`), plus "move to other lane" for memes.
- Live posts can be taken down at any time. The admin dashboard shows "N memes waiting" when there are any.
- A "Storage used" line shows the total image size against the 0.5 GB plan.

### The wall (students)

- Three lanes, newest first, about 10 items each, swiped sideways; "See all" opens the full grid with
  **New** / **Top this week** (by 😂 count over the last 7 days).
- Each card: image, caption, poster's display name (first name + last initial, from the roster), reactions.
- Tapping a meme opens it larger. Poster can delete their own post.
- **Stickers:** "Save for WhatsApp" downloads the 512×512 WebP. On phones that support it, the Web Share
  API offers to share the file straight to WhatsApp. One-line help text explains "Add to sticker pack".

### Images and cost

- Served from `/api/fun/[id]/image`, members only, with `Cache-Control: private, max-age=31536000,
  immutable` (posts never change once approved), so each phone downloads each image once.
- Lanes load only thumbnails' worth of posts; "See all" pages paginate (24 at a time).

### Notifications

- None to the whole section. Optional (builder's call, default on): a push to the poster when their post is
  approved.

### Offline

- `/fun` follows the existing network-first page caching; images are already cache-friendly.

## Calls made by Claude (owner to check)

1. Reactions are 😂 🔥 💀, once each per person; no comments.
2. Names show as first name + last initial (e.g. "Aarav M."), not full name or roll.
3. 5 posts per student per day; captions up to 140 characters.
4. A poster can delete their own post; the admin can take any post down.
5. The poster gets a push when their post is approved; nobody else is notified.
6. Posts made by the admin (if signed in as a student too) still go through the queue: simplest and fair.
7. A menu link "Fun corner" is added (the header burger breakpoint may need another nudge).

## Left to the builder

- Exact component structure, CSS (follow the site's dark Apple-style theme), and URL shape for "See all".
- Client-side encoding details (canvas → `toBlob('image/webp')`, quality steps to hit the size target).
- Tests: unit tests for validation and the repo; one e2e covering post → pending → approve → visible with
  name → react → sticker download; keep within the 8-admin-sign-ins e2e budget (reuse storageState).
