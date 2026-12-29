# DormDrobe handover

Updated 29 December 2026 · Windows / PowerShell · Asia/Manila

## Start here

Start new work from **`main`** in a dedicated worktree. The older `jubilant-spider` worktree and `add-app-store-compliance-pwa` branch have been merged and removed.

- **No `.env` copy needed:** DormDrobe is local-first with no backend or Supabase connection. Any git-ignored `.env` in the main folder holds unused legacy Supabase keys and does not need to be copied into new worktrees.
- **Read first:** [CLAUDE.md](CLAUDE.md), [README.md](README.md), [CHANGELOG.md](CHANGELOG.md), [AUDIT.md](AUDIT.md), and [RELEASE.md](RELEASE.md).
- **Non-negotiable rules:**
  - Wait for the loading gate before writing wardrobe data.
  - Show underwear and socks with `IntimatesMockupBadge`, never photographic images.
  - Record notable changes under `[Unreleased]` in `CHANGELOG.md`.
  - Keep core flows local-first and offline-capable (no accounts, ads, tracking, or backend server) and keep shared Expo code compatible with native builds.
  - Preserve `comparison/` as historical before/after evidence.

## Done

- **Audit & PWA hardening** (see [AUDIT.md](AUDIT.md)): offline service worker, legal/help routes (`/privacy`, `/terms`, `/support`, `/about`, `/licenses`), versioned terms acknowledgment, multi-tab write safety, separate photo storage, resilient backup/restore, accessibility fixes, and GitHub Actions CI (`.github/workflows/check.yml`).
- **UI & workflow polish:** unified `Sheet` drag-to-close, app-like Back navigation, unsaved-work prompts, bottom toasts with navigation targets, place-first `ScreenHeader`, real offline sample photos, and streamlined Closet filters.
- **Quick Look, Fit Gen & Cutout pass:**
  - Closet long-press quick look (`src/components/GarmentPeek.tsx`).
  - Single-screen Fit Gen board with peeking side cards, pins, and extras (`src/components/FitBoard.tsx`).
  - Improved on-device background removal for web and Expo Go (`src/utils/cutout.ts`, `src/components/CutoutHost.native.tsx`, `scripts/cutout.mjs`, `react-native-webview`).
  - Sheet pull-down refinements (`src/components/Sheet.tsx`) and Home quick-action cards (`src/screens/HomeScreen.tsx`).
  - Verified with `npm run typecheck` and `npm test` (all 12 test suites passing, 0 accessibility/layout problems across 3 viewport sizes).

## Checks

Requires Node 24, npm, and Microsoft Edge (or set `BROWSER_CHANNEL=chrome`). Stack: Expo 58, React Native 0.88, React Navigation 7, TypeScript 6.

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
```

- `npm test` runs the full production web build (`expo export -p web && node scripts/site.mjs`) and executes all 12 browser test groups in `tests/all.mjs`: `smoke`, `data`, `photos`, `offline`, `back`, `sheets`, `social`, `native`, `cutout`, `peek`, `fitgen`, and `screens`.
- To run specific suites after a build: `node tests/all.mjs data photos`.
- After changing `src/utils/cutout.ts`, run `npm.cmd run cutout` to regenerate `src/utils/cutoutPage.ts` for native builds.
- `npm.cmd run test:pwa` repeats the smoke test on the Firebase Hosting emulator with production headers (requires Firebase CLI and port 5000).

## Next

**Public launch is on hold** until these human/operator steps in [RELEASE.md](RELEASE.md) are completed:

1. **Hosting & contact setup:** Configure a monitored `SUPPORT_EMAIL`, permanent `SITE_URL`, and `FIREBASE_PROJECT` (strict release builds with `RELEASE=1` refuse to run without the first two).
2. **Policy review:** Review the draft legal copy in `scripts/pages.mjs` (especially the 90-day support email retention commitment, younger users, contact details, and effective date).
3. **Real-device testing:** Test the release preview on a physical iPhone and Android phone (install to home screen, airplane-mode cold launch, camera/gallery permissions, photo cutout, backup export/restore, VoiceOver, and TalkBack).

## Known problems & tech debt

- **Dependency advisories:** `npm audit` reports 21 advisories (10 moderate, 9 high, 2 critical), mostly in Expo build tooling. Handle as a dedicated dependency upgrade pass followed by `npm test`.
- **Memory scaling:** All wardrobe photos are loaded into memory at launch, so memory usage grows with large closets.
- **Unused components:** `BackgroundOrbs.tsx`, `GlassCard.tsx`, `LocationFilter.tsx`, and `OutfitRowSlider.tsx` remain in `src/components/` and can be pruned in a cleanup pass.
- **Native builds:** iOS and Android code is typechecked and covered by simulated tests (`tests/native.mjs`), but has not yet been compiled and run on physical devices.
