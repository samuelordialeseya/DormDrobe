<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-lockup-light.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/logo-lockup.svg" />
    <img src="assets/logo-lockup.svg" alt="DormDrobe" height="56" />
  </picture>
</p>

<p align="center">Know where your clothes are before you pack.</p>

DormDrobe is a free wardrobe app for students who split their week between a dorm and home. It keeps track of where each piece is, what's clean, and what's already in your bag.

**Status:** not published yet. There is no public web address, and it isn't on the App Store or Google Play. For now, you run it from this repository. [RELEASE.md](RELEASE.md) lists what has to happen before launch.

## What it does

- **Places:** every piece is at the dorm, at home or in your bag. You can rename all three.
- **Laundry:** pieces go Clean → Worn → In Laundry → Clean. You can wear something again before washing it, and "Wash all" marks the laundry you're looking at as clean.
- **Pack Bag:** tap what you're bringing, or let "3-Day Weekend" pick up to 3 tops, 2 bottoms, 3 underwear and 1 pair of shoes from the clean clothes where you are.
- **Unpack:** when you arrive, move everything out of the bag at once. If some of it is worn, you choose whether to mark it clean, send it to laundry or leave it as is.
- **Outfits:** see a whole outfit at once in Fit Gen. Shuffle a random mix, swipe a piece to change it, and add a jacket, accessory, socks or underwear if you like. Or choose step by step in Guided Fit. Save looks to the Lookbook, see whether each one is ready where you are, and look back at what you wore in the Wear Log.
- **Add clothes:** take a photo or choose one from your gallery. DormDrobe can also remove the background, right on your device. School uniform pieces can have their own tag.

Underwear and socks appear as drawn badges, never as photos.

A new closet starts with 51 sample pieces so you can look around. Clear them in Settings when you're ready to add your own.

## Run it

You need [Node.js](https://nodejs.org/) 24 (the version the automated checks use) and npm.

```bash
git clone https://github.com/samuelordialeseya/dormdrobe.git
cd dormdrobe
npm ci
```

**In a browser**

```bash
npm run web
```

**On your phone with Expo Go**

```bash
npm start
```

Install a version of Expo Go that supports Expo SDK 58 and connect your phone to the same network as your computer. Then scan the QR code with the Camera app on iPhone, or from inside Expo Go on Android.

Expo Go is handy for trying things out, but the web version is the main one. In Expo Go, restoring a backup isn't available, and the sample photos load from the internet.

**Production build**

```bash
npm run build
```

This exports the web app to `dist/`, then adds the help and policy pages, license notices and the file list for offline use. Running `expo export` alone skips those. Follow [RELEASE.md](RELEASE.md) before putting a build online.

## Test it

```bash
npm run typecheck
npm test
```

`npm test` makes a production build, then runs the checks in a real browser. It uses Microsoft Edge; set `BROWSER_CHANNEL=chrome` to use Chrome. The type check and these tests also run on GitHub for pull requests and pushes to `main`.

| Group | What it checks |
| --- | --- |
| `smoke` | First visit, backup, restore, deletion and offline pages |
| `data` | Saving, damaged records, backups and several open tabs |
| `photos` | Photo storage and upgrades from older versions |
| `offline` | Opening without a connection, and app updates |
| `back` | The Back button and questions about unsaved work |
| `social` | Links opened inside Messenger, Facebook, Instagram and TikTok |
| `sheets` | Sheets, tabs, messages and the keyboard |
| `native` | Pulling sheets down and removing backgrounds in Expo Go, replayed without a phone |
| `cutout` | How well backgrounds are removed, and doing it in Add Item |
| `fitgen` | Shuffling, swiping, keeping and saving outfits in Fit Gen |
| `screens` | Accessibility and layout on every screen, at three sizes |

Phones use a generated copy of the background remover: run `npm run cutout` after changing `src/utils/cutout.ts`.

After a build, you can run only the groups you need, for example `node tests/all.mjs data photos`. `npm run test:pwa` repeats the smoke check with the real hosting headers and needs the Firebase CLI.

## Project layout

| Path | What's there |
| --- | --- |
| `App.tsx`, `index.ts` | App start and the loading screen |
| `src/screens/`, `src/navigation/` | Home, Closet, Outfits and Settings, plus Add Item and Pack Bag |
| `src/components/` | Cards, sheets, the tab bar, badges and other shared parts |
| `src/context/WardrobeContext.tsx` | Wardrobe data and everything that changes it |
| `src/theme/theme.ts` | Colors, spacing and text sizes |
| `src/types/`, `src/utils/` | Data types, storage, photos, backups and sample clothes |
| `public/` | Welcome page, offline support, icons and sample photos |
| `scripts/` | Policy and help pages, the site build and the smoke check |
| `tests/` | Browser tests |
| `marketing/` | Launch materials |

Built with Expo 58, React Native 0.88, React Native Web, React Navigation 7 and TypeScript 6.

## Privacy and offline use

- No account, ads, analytics or wardrobe server.
- Your closet is saved on your device, in the browser or app you use. It doesn't sync, so each browser, installed app and phone can have a separate closet.
- The production web build works offline after the first online visit finishes. The development server doesn't.
- Clearing browser data can erase your closet. Export a backup from Settings first, and before changing phones. Backups aren't encrypted and can include your photos, so keep them private.

The full Privacy Policy and Terms are written in [scripts/pages.mjs](scripts/pages.mjs).

## More

- [CHANGELOG.md](CHANGELOG.md): what changed
- [RELEASE.md](RELEASE.md): release checks and steps
- [comparison/index.html](comparison/index.html): before and after screenshots from an earlier review (download the repository and open it in a browser)

## Credits

Made independently by [Samuel Ordiales](https://github.com/samuelordialeseya). DormDrobe is not affiliated with or endorsed by Batangas State University or any clothing brand.

Photos of the sample clothes are from [Unsplash](https://unsplash.com/license) and [Pexels](https://www.pexels.com/license/). The web version uses copies with the backgrounds removed. Brands shown in them belong to their owners.

## License

[MIT](LICENSE)
