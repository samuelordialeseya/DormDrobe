# DormDrobe handover for Opus 5.6

Prepared 22 December 2026 · Windows / PowerShell · Asia/Manila

## Update after the audit

The audit asked for below is done. Read [AUDIT.md](AUDIT.md) for results and open items. The edits described as uncommitted are now local commits on this branch, not pushed. `npm test` runs every check. The rest of this file is the original brief.

## Start here

**Open this folder as the project root**

```text
C:\Users\laptop ni sam\.paseo\worktrees\19cbxnme\jubilant-spider
```

Branch `add-app-store-compliance-pwa` at `6d00c3a` plus **uncommitted edits and new files**. The working directory contains the latest work. A fresh clone, Git archive of HEAD, branch switch or new worktree alone will omit those changes. Keep this folder intact until the work is safely preserved. Inspect status and diffs before editing. Never reset or clean away existing work.

The main checkout at `C:\Users\laptop ni sam\.gemini\antigravity\scratch\dormdrobe` is on `fix/p2-p3-polish` at `e0569fe`, one commit behind this branch at handover. Use it only as a reference. For a ZIP transfer, open the extracted folder containing this file and package.json. It contains a source snapshot without Git history. Return changes as files or patches if the original worktree is unavailable.

## Assignment for the next model

Act as the lead engineer and product reviewer. Audit the entire app and development workflow, then implement and verify every reproducible improvement you can safely make. Prioritize user data, offline reliability and launch blockers, followed by usability, visual polish, accessibility, performance and maintainability. Work through fixes in small, testable batches. Do more than write an audit. Explain major tradeoffs, preserve user work and report anything that still needs evidence or a human decision. Do not publish, push, send messages or connect live services without separate approval.

DormDrobe is a free, local-first wardrobe PWA for Philippine students and adults. Samuel Ordiales is the independent operator. Users manage clothes between dorm, home and transit, pack and unpack, manage laundry, generate outfits and keep wear history. Preserve the warm linen palette, glass cards and location accents. Keep core flows usable offline, without accounts, tracking, advertising, cloud sync or a database server. Firebase Hosting serves static files only. Keep shared Expo code compatible with native builds.

Read CLAUDE.md, RELEASE.md, README.md and CHANGELOG.md first. Follow the loading gate before writing any wardrobe data. Use IntimatesMockupBadge for underwear and socks. Record notable changes under Unreleased. Verify documentation against code, especially old privacy claims and feature counts.

## Folder map

All paths below are relative to the active project root above.

| Path | Purpose |
| --- | --- |
| App.tsx, index.ts, app.json | Expo entry, load gate, first-run handoff and app config |
| src/screens/, src/components/, src/navigation/, src/theme/ | Screens, interaction patterns, navigation and design tokens |
| src/context/WardrobeContext.tsx | Wardrobe state, CRUD, undo, migrations, backup and restore |
| src/utils/, src/types/ | IndexedDB, localStorage fallback, native AsyncStorage, photos, sample records and models |
| assets/, public/icons/, public/samples/ | Branding, install icons and sample garment photos (`.webp`; the older `.png` drawings stay for samples people renamed) |
| public/ | HTML welcome, site.js, site.css, manifest, service worker template and preview image |
| scripts/pages.mjs, scripts/site.mjs | Legal copy and build-time generation of routes, metadata, license notices and offline cache list |
| firebase.json, scripts/smoke.mjs | Hosting settings and executable Edge smoke tests |
| comparison/index.html, comparison/before/, comparison/after/ | Open the gallery locally. Original screenshots and stats are historical evidence. Preserve them. |
| dist/ | Generated hosting destination. Rebuild from source and deploy only this output. |
| .qa/, .expo/, node_modules/ | Ignored local experiments, caches and dependencies. Excluded from transfer. Never run old ad hoc edit scripts. |

## Current state and reproducible checks

Expo 58, React Native 0.88, TypeScript 6, npm lockfile. Previous local tools were Node 24, Firebase CLI 15.27 and installed Microsoft Edge. Use a clean disposable browser profile and sample data. Before npm ci, preserve any local artifacts needed from node_modules. The original baseline export there is disposable. Screenshots are kept separately.

```powershell
git status --short --branch
git diff --stat
npm.cmd ci
npx.cmd tsc --noEmit
npm.cmd run build
npm.cmd run test:pwa
```

Skip Git commands for a ZIP. The smoke command needs the Firebase CLI on PATH and port 5000 available. It uses demo-dormdrobe locally and playwright-core with Edge. Set BROWSER_CHANNEL to chrome for installed Chrome. For manual review after building, run `firebase.cmd emulators:start --only hosting --project demo-dormdrobe` and open http://127.0.0.1:5000. Use the full build because Expo export alone omits generated pages and offline precaching.

The previous pass added /privacy, /terms, /support, /about and /licenses, local versioned terms acknowledgment, Settings changes, deletion, transactional restore, local PWA samples, update prompts, security headers and release documentation. TypeScript, production export and local Hosting smoke checks passed. A simulated second worker revision preserved 51 items. This update test was separate from the committed-source smoke script. No live deployment was made.

Edge measurements from the previous session showed 31 external requests falling to zero, offline launch progressing from splash to Home, and axe rule violations falling from 4 on Home and 5 on Settings to zero in those sampled states. Uncompressed Expo JS grew from 1,247,973 to 1,251,072 bytes. These results are limited to the tested flow. The native store scanner was not run. The [App Store Compliance checklist](https://github.com/mjmirza/app-store-compliance) was adapted manually for web.

## Highest-value investigation queue

These are code-review leads. Reproduce each before treating it as a confirmed user-facing failure.

1. **Storage and recovery.** Test denied or temporarily unavailable IndexedDB, a stale fallback after reopening, quota exhaustion, multiple tabs, interrupted writes and corrupt stored JSON. Verify a failed write never leaves a misleading success message. Inspect the erase path when IndexedDB is blocked. Verify only DormDrobe records are touched, no old data returns, and users can export before deletion.
2. **Backup compatibility.** Round-trip real synthetic photos and prior export formats. Test malformed image bytes, duplicate IDs, dangling outfit and wear references, unsupported versions, oversized files and partial records. Confirm failures preserve all previous data, including names and logs. Verify privacy protections for existing remote URLs as well as imports.
3. **PWA upgrades.** Test upgrading from the original worker and between two current builds, cache cleanup, update deferral, interrupted installs, deep links, direct legal visits and offline cold starts. Check production URLs, CSP, MIME types, manifest icons, safe areas and install behavior. Exercise actual camera, gallery and background removal on iOS and Android where available.
4. **Product and design.** Walk every tab, empty and sample wardrobes, add/edit, laundry, packing, undo, outfit generation, history, search, keyboard and screen-reader paths. Check narrow devices, desktop, enlarged text, motion preferences, touch targets, contrast and content under the glass tab bar. Compare screenshots at 390 × 844 and 1366 × 900 with matching data.
5. **Engineering workflow.** Create repeatable tests for uncovered behavior and visual comparisons. Review test isolation, build determinism, dependency hygiene, error reporting, CI and release checks. Consolidate duplicated version, legal date and contact settings where useful. Verify the release build cannot accidentally ship preview contact text. Keep credentials out of source and artifacts.

## Release decisions and final deliverables

Public launch is on hold. Confirm a working support inbox or forwarding alias, the production HTTPS origin and Firebase project ID. The build reads SUPPORT_EMAIL and SITE_URL. Set RELEASE=1 for strict validation. FIREBASE_PROJECT is used by the CLI commands in RELEASE.md. No production credentials are included. Moving to another origin requires export and restore.

Have Samuel review the policy drafts, particularly the proposed 90-day support email retention commitment, younger users, contact details and effective date. Verify physical-device installation and offline use. No legal certification or universal accessibility claim has been made.

Finish with a concise severity-ranked report of findings, fixes and remaining risks, commands and actual results, updated documentation, before/after evidence and a clear release recommendation. Separate verified results from untested assumptions and explain anything that still blocks release.
