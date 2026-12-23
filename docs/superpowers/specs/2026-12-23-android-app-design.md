# Android app: design

Status: approved by the owner on 23 Dec 2026. Goes out with Term III on 4 January 2027.

## Why

Only 7 of 64 students had notifications on (17 Dec), and the site has to be found again in a browser each
time. An app gives Android users an icon, a full screen and notifications, without a second product to
maintain.

## Goals (chosen by the owner, 23 Dec)

- Quick to open: an icon, full screen, no browser bar.
- Reliable notifications: homework, class changes and placement alerts.
- Works offline: the pages already opened, such as timetable and seat.
- Android only. iPhone users keep "Add to Home Screen".
- Shared as a direct download, together with Term III.

**Not included:** a home screen widget (dropped by the owner, 23 Dec), Google Play, an iPhone app, and any
feature that exists only in the app.

## What it is

A small Android app that opens https://section-e-lilac.vercel.app full screen, drawn by the phone's own
browser (a "Trusted Web Activity"). There is no second copy of the site: every site update appears in the
app without a new version. A new version is needed only to change the name, icon, colours or address.

## What a student sees

1. Opens the "Get the app" page from a WhatsApp link and taps **Download for Android**.
2. Android asks once to allow installs from that browser or from WhatsApp. The page says so beforehand.
3. The app opens full screen on the home page. They sign in with roll number and PIN if asked.
4. The site's own notifications sheet offers to turn notifications on. The app cannot turn them on for them.

Offline, it shows the same saved pages and "You're offline" notice as the site. The very first opening needs
internet. During a term break it shows the break page, like the site.

## Parts

**1. App project**, in its own folder `D:\Section_E-app`, outside this repository. Made with Bubblewrap,
Google's tool for this. Name "Section E", existing icons, red and dark colours from the site, notifications
on, Android 7 or later. Package name `app.vercel.section_e_lilac`; it can never change after release.

**2. Link file** on the site: `public/.well-known/assetlinks.json`. It proves that app and site belong
together. Without it the app shows a browser bar. It holds only the app's name and the key's public
fingerprint, and it stays reachable during the break. This goes live first, on its own, so the app can be
tested on a real phone.

**3. "Get the app" page** (`/app`), in Release 2. Open without signing in. Android: download button, version,
install steps. iPhone: the Add to Home Screen steps the site already has. Computer: both. It is linked from
the footer and hidden inside the installed app. The app file is served from the site itself.

## Signing key

The owner makes the key by running one command in their own terminal, and types its password there, now and
at each new version. Claude never sees the password. The key stays out of the repository and Drive folders
shared with the class. The owner keeps a second copy somewhere safe: if it is lost, the app can't be updated,
and everyone has to uninstall it and install a new one.

## Google's 2027 rule

Google extends developer verification worldwide during 2027; no exact date, and none for India. Then an
unregistered app needs extra steps and a one-day wait to install or update.

The plan is a free limited distribution account (Google account, no government ID). Its rules, from Google's
help pages (support.google.com/android-developer-console, answers 16640817, 16640821 and 17131204):

- Up to 50 phones at a time. Each is approved once: the student opens a link, gets a code, and the owner
  enters it in the console. Links last 7 days.
- Only an app name never seen on Android before can be registered. **So the name is registered before the
  app is installed on any phone, the test phone included.**
- Phones that aren't approved can't install or update a registered app. Not stated: whether this already
  applies in India before the rule starts here. Tested with one unapproved phone before launch.
- The help pages say the plan can't be changed later; the FAQ says moving from limited to full is supported.
  So count the Android phones first. If there are more than 50, take the $25 account, which needs ID.

## Steps that need the owner's yes or action

1. Count the Android phones in the class, then create the Google developer account.
2. Yes to install Java 17 and the Android build tools on this laptop.
3. Make the signing key.
4. Register the app name with the key's fingerprint and wait for Google's email (no review time stated).
5. Yes to put the link file live (small pull request), before the break starts on 31 December if possible.
6. Approve one Android phone, install the test version and go through the checks below.
7. Yes to Release 2, which carries the "Get the app" page (3 January).
8. Approve classmates' phones, if the test shows it is already needed.

## Checks before it goes out

- Opens full screen with no browser bar, and the back button and links to Drive or Unstop behave.
- Sign-in lasts after the app is closed and reopened.
- A real notification arrives with the app closed, and tapping it opens the right page. Note whether it
  shows the Section E name.
- Timetable and seat open in flight mode after one visit.
- An unapproved phone: can it install the app today or not?
- A second version installs over the first without losing sign-in.
- Tried on two makes of phone if possible, one of them with a browser other than Chrome as default.

If registration is still waiting, the phone checks fail or the exams leave no time, Term III still goes live on 4 January without the
download button, and the app follows.

## Limits to tell the class

- Some phones delay notifications to save battery; the app can't override that.
- A phone without a suitable browser shows a thin browser bar at the top. Everything still works.

## Approaches considered

- **App that runs the site in the phone's browser (chosen):** smallest job, and existing notifications and
  offline pages are reused.
- **The same plus a next-class widget:** new Android code and the main risk before 4 January. Dropped by the
  owner. It can be added later without starting again.
- **Site inside a basic app window (WebView):** the site's notifications don't work there.
- **Separate native app:** a second product to build and update.

## Decided by Claude, please check

- The package name, the separate project folder and the `/app` address.
- The app file is hosted on the site, not on Drive.
- The link file goes live on its own before Release 2.
