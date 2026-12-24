# Changelog

All notable changes to the **DormDrobe** project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **Links opened inside Messenger, Facebook, Instagram and TikTok suggest Safari or Chrome first**, with a Copy Link button, because a closet started in those apps' own browsers may not show up elsewhere. You can still continue there, and a closet already started there opens as before (`public/site.js`).
- **Messages lead to what they are about**: tap "Logged…" to open the Wear Log, "Added…" to open the piece, "Packed…" to open the bag, and so on. A second line says where the tap leads (`src/utils/destinations.ts`). Undo stays its own button. While Add Item, Pack Bag or Guided Fit is open, a tap only closes the message.
- **A simpler top of Closet**: one row holds the Dorm/Home switch, search and filter, with plain tabs below. Clothing types, School uniform and Show all places moved into a Filter card, and filters that are on show as small tags you can remove.
- **Quick actions at the top of Home**: Get Dressed, Pack Bag and Add Clothes are now three buttons side by side.
- **Real photos for the sample clothes**: 41 cut-out photos from Unsplash and Pexels replace the drawings, and names, colors and brands now match them. They are part of the app, so they work offline. Untouched samples in an existing closet switch over by themselves; renamed or changed ones stay as they were. Underwear and socks keep their badges.
- **Back works like in an app**: it closes the open garment, dialog or task first, steps back through Guided Fit, then goes to Home, then leaves. Before, one press left DormDrobe from anywhere (`src/utils/backLayers.ts`).
- **One kind of sheet** (`src/components/Sheet.tsx`): a garment, Add Item, Pack Bag, Unpack, Wear Again and Save to Lookbook all open the same way and close by pulling down anywhere on their top area, not only the small handle.
- **Tabs behave like app tabs**: tapping the tab you're on scrolls it to the top, and a reload or a visit to a help page brings you back to the same tab. A fresh launch still opens on Home.
- **Room for the keyboard**: the tab bar steps aside while the on-screen keyboard is open, and the keyboard's Next key moves to the next field in Add Item.
- **Settings as short rows** instead of large number tiles and an always-open form. Tap a place to rename it in a sheet. The counts are under Pieces, and Protected Storage shows whether it is on.
- **One set of text sizes** (`FontSize` in `src/theme/theme.ts`): eight instead of 25, and nothing below 11px. Labels drawn inside garment badges are not counted. `npm test` checks every screen for it.
- **Unfinished work asks before it is thrown away**: closing Add Item, Edit Piece, Pack Bag or Guided Fit checks first, but only if you entered or picked something.
- **Checks anyone can run**: `npm test` builds the app and tests saving, backups, tabs, offline use, updates and every screen's accessibility at three sizes. The same checks are set up to run on GitHub.
- **Several tabs at once are safe**: tabs pick up each other's changes, and an outdated tab can no longer overwrite newer data.
- **Undo for a deleted garment also restores its place in saved outfits.**
- **Shared `ScreenHeader`** (`src/components/ScreenHeader.tsx`): one title / subtitle / trailing-actions / switch-row layout used by Home, Closet, Outfits and Settings, so the tabs line up. It shows a hairline once content scrolls under it.
- **Place wash and icon tile**: Home, Closet and Outfits headers get a soft wash of the current place's color (indigo for the dorm, ochre for home) that cross-fades when you switch, and Home and Outfits add a place icon tile beside the title. Settings stays neutral.
- **Installable, native-feeling PWA shell** (`public/index.html`, `public/manifest.webmanifest`): edge-to-edge safe areas (`viewport-fit=cover`), iOS/Android home-screen tags, a DormDrobe home-screen icon made from the brand mark (`public/icons/`), a linen status bar instead of a black one, and a launch screen that shows right away and fades out once the closet has loaded.
- **Works offline**: a service worker (`public/sw.js`) caches the app so it opens instantly and without a connection. Wardrobe data still lives only on the device.
- **Haptic feedback** (`src/utils/haptics.ts`, Android only; iOS browsers don't allow it): ticks on tab switches, the Dorm/Home switch, status and location chips, Wear / status buttons, toasts, confirm dialogs, and swipe-to-close.
- Switching tabs now crossfades quickly instead of cutting.
- **Discreet Intimates Apparel Mockup Badges**: Replaced all realistic photographic images of underwear and socks across the Fit Generator swiper, Lookbook collage, Wear Log, Closet cards, and garment sheets with refined boutique apparel packaging mockup badges (`IntimatesMockupBadge`). Emblazoned with boutique vector emblems (`SockIcon` and `UnderwearBriefsIcon`), prominent garment names, brand labels, and color swatches for instant, aesthetic identification without photographic intimacy.
- **5P & 6P Outfits Studio Options**: Expanded the Outfits tab (Fit Studio) with 5-piece and 6-piece combinations accommodating Socks and Undergarments, featuring dedicated tier dividers, lock pins, custom Sock boutique glyphs, horizontal Lookbook piece collage preview, and complete wear logging.
- **Closet zones**: Closet is now split into **Clean & Ready**, **Worn & Laundry** and **In Bag**, scoped to the location you're at (with a "Show all places" toggle).
- **1-tap status button on every clothing card**: `Wear` → `To Laundry` → `Mark Clean`, each with an Undo toast.
- **Pack Bag checklist session**: tick clothes (filters + 3-Day Weekend preset) and put them in the Transit Bag in one tap.
- **Smart Unpack**: when the bag holds worn / laundry pieces you choose to mark them clean, send them to laundry, or keep their status. Undo restores each piece's own location and status.
- Laundry batch actions on the Worn & Laundry zone: **Worn → Laundry** and **Wash all → Clean**.

### Changed
- **Welcome, the help pages and Guided Fit match the rest of the app**: linen, ink and white cards instead of green or plain white with cool grays. Welcome says photos stay "on this device", and Get Started sits near the thumb.
- **Restoring a backup asks in DormDrobe's own dialog**, which names the file, instead of the browser's pop-up.
- **Add Item and Pack Bag cover the tab bar** as full-height sheets (`RootNavigator`, `PackBagScreen`), so you can't switch tabs with a half-filled form behind you.
- **Messages appear at the bottom**, just above the tab bar, instead of covering Search, Pack and Add. Pull one down to dismiss it. An open sheet or dialog covers them.
- **Guided Fit is quicker**: only its opening step fades in slowly; the others slide in within a quarter of a second, and its buttons stay in place.
- **No more drawn iPhone**: tablets and phones turned sideways now use the whole screen, and computers show the app as a plain centered column (`AppShell` replaces `DeviceFrame`).

### Fixed
- **Guided Fit only says "clean & ready" when it's true**: laundry, misplaced and away pieces are now counted and labeled as what they are.
- **A saved outfit whose clothes were all deleted can't be worn**: Wear This is off and the card says why. If some pieces are left, only those are logged.
- **Home's three buttons show their full names** on phones 360 wide, where they read "Get Dress…" and "Pack B…".
- **A saved outfit with a misplaced piece says so** in the Lookbook, instead of "Ready".
- **A renamed bag goes by its new name** on Home, in Pack Bag and in its messages, instead of "Transit Bag".
- **The Privacy Policy and Terms describe where the closet is kept** in a browser, the installed app and Expo Go, not only "this browser".
- **The README matches the app again**, and the picture shown with shared links has the current look.
- **Privacy and the footer in Settings read cleanly**: the long paragraph under Privacy is now a short line in each row, Turn On looks like a button, Expo Go no longer shows an empty Privacy section, and the footer is centered in short lines.
- **Cards slide down from anywhere**, not only by their top area, and a short card like the place name one no longer needs a longer pull than the screen has room for.
- **No more ringing buzz in Expo Go**: iPhones played a long phone-call vibration for every tap. The short ticks in Android browsers and the installed app are unchanged.
- **Phones turned sideways**: Fit Gen on the Outfits tab was stuck under the tab bar, and long sheets now scroll to their last button.
- **A double tap can't answer a question or close a sheet** that has just opened under your finger.
- **Long place names** are shortened in the Dorm/Home switch instead of printing over each other, and longer warnings are shown in full.
- **Closing a sheet with a text field returns keyboard focus** to the button that opened it (`Sheet.tsx`).
- **Small mismatches**: the bag's count in Settings has the bag's sage instead of blue, and Choose Gallery has a picture icon instead of a sparkle.
- **Add Item starts on the place you're at.** After switching between dorm and home it could still have the earlier place selected.
- **Saving**: a save that fails is no longer reported as done, a dropped storage connection recovers without a reload, and the storage warning clears once saving works again.
- **Damaged records** are kept aside and included in the backup file instead of being silently emptied. If the wardrobe can't be read, samples are never shown or saved in its place.
- **Restore** accepts backups with duplicated samples, repairs repeated IDs, and says how many photos it couldn't keep instead of rejecting the whole file.
- **Offline setup**: reloading during the first setup on a slow connection no longer leaves that visit without offline use.
- **Offline**: addresses with a trailing slash or a typo open offline, and "Check for Updates" always gives an answer.
- **Screen readers and keyboards**: every control has a role and name, selected and checked states are announced (React Native Web was dropping them), dialogs are named and close with Escape, and clothing cards no longer contain buttons inside a button.
- **Touch targets**: small links, chips and icons accept taps in a finger-sized area.
- **Guided Fit and saving an outfit**: rows of tags no longer overlap when tapped, status text is darker, and the clean/worn filter is announced correctly.
- **Small phones (320px)**: long garment names wrap to a second line, long place names are shortened to fit, and "Wear This" and the photo buttons stay on the card.
- iPhones no longer zoom in when a text field is tapped.
- The Closet tab underline lines up with its label.
- Laundry blue and alert red are darker so they are readable on their tints.
- "Reduce motion" is respected by every animated part of the app, not only the Dorm/Home switch.
- Double-tap no longer zooms the page, and long-pressing images no longer opens the browser's "Save image" menu.
- Camera permission and background-removal errors now show a toast on web (they were silent `Alert`s).
- The tab bar is announced as tabs, with the selected tab, to screen readers.

### Changed
- **Photos are shrunk when added** (longest side 1200px; a 6.8 MB test photo became 0.75 MB) and lose their hidden location data.
- **Photos are stored separately from the clothing list**, so a tap no longer rewrites every picture. Wardrobes from earlier versions are converted at the first launch, and backup files stay the same. An older version opened afterwards shows those photos as missing, but keeps them.
- **A big Closet opens quickly**: cards are drawn in batches as you scroll.
- The UNIFORM tag sits beside the brand so the garment name has the full width.
- Garment and unpack sheets keep a readable width in the full PC view.
- **Place-first Home header**: the title is now where you are ("Batangas Dorm" / "Calamba Home", in that place's color) with a one-line status under it ("28 clean · 6 to wash · 4 in bag") and the date moved to the side, replacing the generic "Good morning". The Home cards no longer repeat the place name, and the header now lines up with the cards (it sat 8px in).
- **Bigger Dorm / Home switch**: 44pt tall with larger labels, the active label takes the place's color, it's announced to screen readers as a "Current location" radio group, and it skips its spring animation when the device's "reduce motion" setting is on.
- Bottom navigation is now 4 tabs (Home, Closet, Outfits, Settings); the separate Pack & Wash tab is gone.
- Enhanced liquid glassmorphism texture on bottom navigation bar with dual specular sheen, beveled top rim reflection, multi-stop diffusion, and blur backdrop.
- Home is simplified to a bag banner, three tappable Clean / Laundry / Bag counters and three quick actions.
- Cleanliness lifecycle simplified to `Clean → Worn → In Laundry → Clean`. Stored `drying` items are migrated to `In Laundry`.
- Outfits follows the Home location switch and defaults to "Clean items only".

### Removed
- `BatchActionScreen` and `ClosetFilterDrawer` (replaced by the Closet zones).

## [1.0.0] - 2026-10-22

### Added
- **Interactive Garment Detail Sheet**: Spring-based bottom sheet interaction with one-tap status cycling and location moves.
- **Botanical Cleanliness Lifecycle**: Five-state triage flow (`Clean` -> `Worn` -> `In Laundry` -> `Drying` -> `Clean`).
- **Commuter Packing & Luggage Assistant**: Automated packing formulas and batch suitcase transfers between Dorm, Home, and In-Transit Bag.
- **Fit Studio Lookbook**: Multi-row capsule outfit mixer with live item availability indicators.
- **Offline-First Storage Engine**: Fast local caching with optimistic UI state transitions and Supabase cloud synchronization.

### Changed
- Replaced emoji indicators with standardized Phosphor vector iconography.
- Upgraded navigation bar and action cards to Apple-inspired Frost Liquid Glass aesthetic.
- Enhanced color hierarchy across all screens to ensure high-contrast readability.
