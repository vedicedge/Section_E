# Android App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Android app that opens the Section E site full screen, shared as a direct download with Term III.

**Architecture:** A Trusted Web Activity made with Bubblewrap in `D:\Section_E-app`, outside this repo. The site adds a static link file (live branch) and a "Get the app" page (Release 2).

**Tech Stack:** Bubblewrap 1.28.1, Temurin JDK 17, Android SDK 36; Next.js, vitest, Playwright on the site.

**Spec:** `docs/superpowers/specs/2026-12-23-android-app-design.md`

## Global Constraints

- Package name `app.vercel.section_e_lilac`, name "Section E", Android 7 (API 24) or later. The package name never changes.
- The key's password is typed only by the owner in their own terminal. Never read, ask for or log it.
- No install on any phone before the name shows "Registered" in the Android Developer Console.
- Merging to `claude/college-section-website-w3mdsk` deploys. Commit, push and merge only on the owner's yes.
- The "Get the app" page goes live only with Release 2 (3–4 January 2027).

## Review Focus

- Link file served with the wrong type or fingerprint: the app shows a browser bar (Task 3).
- `/app` opened on an iPhone, a computer, or inside the app: each needs its own content (Task 6).
- An app update signed with another key: it must be refused before it is published (Task 4).
- Term break on: the link file and the download must still be reachable (Tasks 3 and 6).
- Student signed in to Chrome opens the app: they should stay signed in, or be asked once (Task 5).

### Task 1: Tools and project (done 23 Dec)

- [x] JDK 17 in `tools/jdk-17` (checksum matched), Bubblewrap from npm, `twa-manifest.json`, `generate.cjs`.
- [x] `node generate.cjs` prints `Project made for app.vercel.section_e_lilac 1.0.0`.

### Task 2: Owner's setup

- [x] Owner runs `setup.ps1`: Android tools with Google's licence, then the signing key.
- [x] `node fingerprint.cjs` prints 32 hex pairs. Keep the output for Tasks 3 and 4.
- [ ] Owner registers the package name with that fingerprint and waits for "Registered".

### Task 3: Link file (branch `claude/android-app`)

**Files:** create `public/.well-known/assetlinks.json`, `tests/unit/asset-links.test.ts`.

- [x] Failing test: the file parses as JSON; one entry; `relation` is `["delegate_permission/common.handle_all_urls"]`; `target.namespace` is `android_app`; `target.package_name` is `app.vercel.section_e_lilac`; `sha256_cert_fingerprints` has one value matching `/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/`.
- [x] Add the file with the Task 2 fingerprint. Run vitest, tsc and the e2e suite.
- [x] Add an e2e check that it returns 200 and `application/json` while the term break is on.
- [ ] On the owner's yes: commit, push, pull request, merge. Then the live address returns the same file.

### Task 4: Build and sign

- [x] `gradlew assembleRelease` (JDK 17) makes `app-release-unsigned.apk`, 0.9 MB, version 1, API 24.
- [ ] Owner runs `sign.ps1`; Google's signing tool asks for the password itself. Output: `section-e.apk`.
- [ ] `apksigner verify --print-certs section-e.apk` shows the Task 2 fingerprint; `aapt dump badging` shows the package name, version 1 and API 24.

### Task 5: Phone checks

- [ ] Owner approves one phone in the console and installs the APK.
- [ ] Go through every check in the spec, including the unapproved phone and a version 2 update.

### Task 6: "Get the app" page (branch `claude/release-2`)

**Files:** create `src/app/(main)/app/page.tsx`, `src/app/(main)/app/app.module.css`, `src/components/AppInstall.tsx`, `src/lib/app-release.ts`; modify `src/components/SiteFooter.tsx`; test `tests/unit/app-release.test.ts`, `tests/e2e/app.spec.ts`.

**Interfaces:** `src/lib/app-release.ts` exports `APP_RELEASE: { version: string; file: string; sizeMb: string }` and `installView(userAgent: string, touchPoints: number, standalone: boolean): 'installed' | 'android' | 'ios' | 'computer'`.

- [ ] Failing unit tests for `installView`: Android, iPhone, iPad that reports itself as a Mac with touch, Windows, and standalone (always `installed`); and that `public` + `APP_RELEASE.file` exists.
- [ ] Android shows the download button, version and three install steps. iPhone reuses `HomeScreenSteps`. Computer shows both. Installed says "You're already in the app."
- [ ] Footer link "Get the app" for everyone, hidden in standalone mode by CSS `@media (display-mode: standalone)`.
- [ ] e2e: a visitor who isn't signed in opens `/app` and downloads the file as `application/vnd.android.package-archive`.
- [ ] Run vitest, tsc and the full e2e suite.

### Task 7: Launch

- [ ] Goes live inside the Release 2 merge on the owner's yes. Then the live download matches the signed APK by SHA-256.
- [ ] WhatsApp message for the class; approve phones if Task 5 showed it is needed.
