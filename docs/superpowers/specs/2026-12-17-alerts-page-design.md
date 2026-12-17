# Alerts page and notifications pop-up: design

Status: approved by the owner on 17 Dec 2026 ("Build both"). Goes live with the 4 January 2027 update.

## Why

Homework, announcements, placement talks and posters answer one question ("what do I need to know or
do?") from three pages plus the home page. Each is little used on its own, and only 7 of 64 students
have notifications on, partly because the switch sits at the top of the Homework page only.

## Alerts page (`/alerts`)

- **Needs you:** homework and the student's own placement talks, nearest date first: today, tomorrow,
  later, then homework whose date isn't known yet. Homework can be ticked off; a talk can't, and goes
  once it has started. Compulsory case competitions join this list in step 5 of the morning brief.
- **Notices:** announcements, newest first, marked "New" until seen. Opening Alerts marks them seen.
- **Events:** posters, until each one ends.
- Then the notifications switch, and past homework (14 days).
- Visitors see the events and a prompt to register. A talk shows only to students on its list.

**Menu:** one "Alerts" link replaces Homework, Announcements and Posters. Its count is unticked homework
due today or tomorrow plus unread notices.

**Home page:** one Alerts card at the top (shown only when there is something) replaces the announcement
banner, the homework box, the placement notice and the poster row. The Homework tile becomes an Alerts
tile. "Coming up" and the exam countdown stay.

**Old links:** `/homework`, `/announcements` and `/posters` go to `/alerts` (temporary redirects, so they
can be undone). The service worker does the same itself, so old links also work offline.

**Unchanged:** admin pages, tables, ticks, seen counts, reminder settings. No migration.

## Notifications pop-up

A sheet from the bottom of the screen on the home page and Alerts, for signed-in students only, a few
seconds after the page opens.

- Our sheet comes first; the browser's own question only follows a tap on "Turn on notifications",
  because a "Block" there can't be asked again.
- iPhone or iPad in the browser: shows the Add to Home Screen steps instead of the button.
- Shown at most 3 times per device, at least 7 days apart. Showing it counts, whatever the student does.
- Never shown: notifications already on, blocked or not possible; offline; during a mock test; or when
  the device can't remember that it was shown.
- It doesn't take over the page: no dimming, and focus isn't moved. Escape or "Not now" closes it.

## Fun corner removed

Removed in the same release (no posts since it opened on 9 December): student and admin pages, server
routes, menu links. `/fun` links open the home page. Its two empty tables stay, unused.

## Considered and not chosen

- Grouping the old links under one menu heading: still four places to check.
- One list sorted only by date: posters would bury deadlines.
- Asking with the browser's own question straight away: one "Block" is final.
