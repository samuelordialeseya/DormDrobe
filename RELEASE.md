# DormDrobe web release

**Status — suitable for local testing. Hold public launch.** Review the [side-by-side captures](comparison/index.html) locally. Only the contents of dist belong on Hosting.

## Review before publishing

| Priority | Check | Result or next step |
| --- | --- | --- |
| Blocker | Public support and privacy contact | Set a monitored address, test delivery and replies. Confirm Samuel Ordiales as operator. |
| Blocker | Policy accuracy | Review the [policy source](scripts/pages.mjs), effective date, support email retention of 90 days after resolution, handling of younger users, hosting and provider details. Confirm the mailbox process actually supports this commitment. |
| Blocker | Hosting identity | Select the Firebase project and permanent HTTPS origin. Each browser origin has separate storage. Export before moving a wardrobe to a new origin. |
| High | Production device checks | Test the release preview on an actual iPhone and Android phone. Check installation, launch in airplane mode, camera/gallery permission denial, photo cutout, export, restore, keyboard access and screen readers. |
| High | Data loss and deletion | Emulator tests passed for transaction abort, invalid file, custom photo, full deletion, preference-preserving clear and reload. Restricted storage can require browser site-data removal. |
| High | Offline startup and privacy | Edge passed offline startup and public pages. No third-party requests were observed during the sampled session. Check preview headers and network log again on the intended host. |
| Medium | Accessibility | No automated violations on the sampled Home, Settings, welcome and information screens in Edge. This is not a WCAG certification. |
| Medium | Updates | A simulated worker replacement displayed an update prompt and preserved 51 items. Verify another preview revision before launch. |

Manual review adapted from the [App Store Compliance checklist](https://github.com/mjmirza/app-store-compliance/blob/main/docs/PRE-SUBMISSION-CHECKLIST.md) for a free web app. No native store scanner, listing, or store approval is implied. Reference the [National Privacy Commission](https://privacy.gov.ph/the-right-to-be-informed/) and [Firebase privacy information](https://firebase.google.com/support/privacy) when reviewing the drafts. No legal sign-off has been obtained.

## Reproduce locally

Use Node 24, npm, Edge and the Firebase CLI. The tests use a disposable local demo project on port 5000. Set BROWSER_CHANNEL to chrome to use an installed Chrome browser instead.

```powershell
npm.cmd ci
npx.cmd tsc --noEmit
npm.cmd run build
npm.cmd run test:pwa
```

Use the full build command. It exports the Expo app and then generates the policy pages, license notices, metadata and versioned offline asset list. Development mode alone does not provide the production shell. Unconfigured builds mark pages noindex and show a pending contact. Never publish them.

## Release preview and rollback

After operator review, set SUPPORT_EMAIL, SITE_URL and FIREBASE_PROJECT in the shell. SITE_URL must be the complete production HTTPS origin without a final slash. FIREBASE_PROJECT is the project ID for its default Hosting site. Sign in to the Firebase CLI with a project-authorized account.

```powershell
$env:RELEASE = '1'
npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
npm.cmd run test:pwa
if ($LASTEXITCODE -ne 0) { throw 'Tests failed' }
firebase.cmd hosting:channel:deploy review --expires 7d --project $env:FIREBASE_PROJECT
```

The preview URL is externally accessible. Use only sample data. Check /, /privacy, /terms, /support, /about, /licenses, /sitemap.xml, /manifest.webmanifest and /sw.js. Check cache control, CSP, the social card, support links and clean URLs. Confirm offline startup after closing all tabs and a second deployment with the app open. For material terms updates change the date in scripts/site.mjs and the acceptance version in public/site.js together.

After separate publication approval, deploy the reviewed build with `firebase deploy --only hosting --project $env:FIREBASE_PROJECT`. Recheck live URLs and installation. For a bad release, roll back to the previous version in Firebase Hosting release history and use Check for Updates. A Hosting rollback cannot recover deleted browser data. Avoid clearing site data during recovery.