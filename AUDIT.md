# DormDrobe audit, 22 December 2026

**Recommendation: ready for testing on real phones, not yet for public launch.** No known problem in the code blocks release. What remains needs a person: a working support address, a permanent web address, a policy review and tests on a real iPhone and Android phone.

Every result below comes from Microsoft Edge on Windows against a local copy. Nothing was pushed or published.

## Found and fixed

| Severity | Problem on the original build | Now |
| --- | --- | --- |
| Critical | Two open tabs overwrote each other's changes | An outdated tab is stopped and reloads the newer data |
| Critical | If browser storage was briefly unavailable, sample clothes appeared and could be saved over the real wardrobe | The app stops and offers Retry |
| High | A failed save still showed a success message | The save is reported as failed, and the warning clears after the next good save |
| High | Damaged outfits or wear history were silently emptied | The damaged text is kept and goes into the backup file |
| High | A backup containing duplicated samples could not be restored | Restores, with repeated IDs repaired |
| High | After storage dropped, saving failed until a reload | Reconnects by itself |
| High | Clothing cards put buttons inside a button; selected and checked states never reached screen readers | Separate controls, with states announced |
| Medium | Some addresses failed offline, and a failed update check gave no answer | Both work |
| Medium | Camera photos were stored full size with their location data (6.8 MB test photo) | Shrunk to about 0.75 MB, location removed |
| Medium | A 300-piece Closet took 6.9 s to open on a simulated slow phone | 1.1 s |
| Medium | At 320px, names and buttons were cut off | Everything readable and reachable |
| Medium | Small tap areas, low-contrast blue and red, unnamed icons and dialogs | Fixed on every screen checked |
| Low | iPhones would zoom in on text fields; animations ignored "Reduce motion"; the Closet tab underline was off | Fixed |

## Measured the same way, before and after

| Check | Original | Now |
| --- | --- | --- |
| Accessibility and layout problems, 23 screens at 3 sizes | 437 | 0 |
| Data tests passing (original run had 19 tests) | 3 of 19 | 20 of 20 |
| Open a 300-piece Closet, 4x slowed processor | 6.9 s | 1.1 s |
| Tap Wear with 300 pieces, 4x slowed processor | 2.0 s | 0.65 s |
| App code size, uncompressed | 1.25 MB | 1.26 MB |

21 of the original 437 are steps the tour could not complete, most often because a control had no name to find it by. A few of the data tests check new wording, so the original could not have passed those.

Pictures, original on top: [390px phone](comparison/audit/phone.png), [320px phone](comparison/audit/small.png).

## Behaviour that changed

- Photos are shrunk when added. The full-size original stays in the phone's gallery, not in DormDrobe.
- A backup with a photo hosted elsewhere now restores without that photo and says so. It used to be refused.
- Damaged data stops the app at launch only when the clothing list itself can't be read.

## Still open

| Priority | Item |
| --- | --- |
| Blocker | Support address, permanent web address and Firebase project. The release build refuses to run without the first two |
| Blocker | Samuel's review of the policies, especially deleting support email within 90 days |
| Blocker | Real iPhone and Android: install, camera, cutout, offline launch, saving a backup file from the installed app, VoiceOver and TalkBack |
| High | Every save rewrites all photos: about 2 s for 300 pieces on the simulated slow phone. Storing photos separately would fix it, but it changes how data is saved, so it needs a decision |
| Medium | `npm audit` lists 29 advisories, nearly all in Expo's build tools. Update Expo and React Navigation as a separate change, then run `npm test` |
| Low | Four components are not used anywhere: BackgroundOrbs, GlassCard, LocationFilter, OutfitRowSlider |
| Low | The native iOS and Android builds were type checked but not run |

Automated checks find only part of what makes an app accessible. This is not a certification.

## Check it yourself

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
```

`npm test` takes about a minute and a half and needs Edge (or set `BROWSER_CHANNEL` to `chrome`). The upgrade test from the original release also needs a build of commit `6d00c3a`, given as `ORIGINAL_DIST`; it is skipped otherwise.
