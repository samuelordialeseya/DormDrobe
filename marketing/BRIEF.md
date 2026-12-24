# DormDrobe launch brief

Every marketing piece follows this page. If something isn't listed under "What we can say", check it in the app before using it.

## The campaign

- **Goal:** students set up their closet before the first trip back to the dorm. Starting targets: 100 try it, 30 still use it two weeks later.
- **Audience:** BatStateU dormers and weekly commuters first, then other students who split their week between two places.
- **Launch:** Monday, January 18, 2027, if the release blockers are cleared. Small test from January 11.
- **Classes start:** Monday, January 25, 2027 (still to be confirmed with BatStateU's calendar).
- **Budget:** ₱0. No paid ads.

## Message

- **Hook:** Nasa dorm ba o nasa bahay?
- **Promise:** Know where your clothes are before you pack.
- **Reasons to believe:** free, no account, works offline after the first visit.
- **Call to action:** Set up your closet before January 25.
- **Link:** always written as `[LINK]`. There is no public address yet. Never invent one.

## Voice

Taglish, the way a student texts a blockmate: short, warm, a little funny. English for instructions. No hype words, no fake urgency, no guilt about messy rooms. At most one emoji per caption. Say "clothes" or "damit", not "garments" or "wardrobe solution".

## What we can say

- Each piece has a place: dorm, home or your bag. Place names can be changed.
- Pack Bag: tap what you're bringing. "3-Day Weekend" suggests a set. On arrival, Unpack moves everything over at once.
- Mark clothes Clean, Worn or In Laundry. "Wash all" marks the whole laundry clean.
- White uniform tees can carry a Uniform tag.
- Outfits: roll a random mix, go step by step with Guided Fit, save looks, and see whether a saved outfit is ready where you are.
- Add clothes from the camera or gallery. A plain background can be removed.
- Free, no account, no ads, no analytics. The closet is saved in the browser on your phone, not on a server.
- Works offline after the first online visit finishes. Can be added to the Home Screen on iPhone (Safari) and Android (Chrome).
- Made independently by Samuel Ordiales.

## What we can't say

- Anything suggesting BatStateU made, approved or supports it. No university name in graphics, no seal, no school colors as branding. Naming the audience in a caption is fine.
- "Never lose clothes again", "100% secure", "AI stylist", "syncs across phones", "on the App Store / Google Play".
- User numbers, ratings, testimonials or quotes. There are none yet.
- Clothing brand names or visible logos.

## Always mention where it fits

- Open the link in **Safari or Chrome**, not inside Messenger, Instagram or TikTok. Those can keep a separate closet.
- Data stays in that browser, so export a backup before changing phones or clearing browser data.

## Look

| Use | Color |
| --- | --- |
| Background linen | `#F6F5F0`, deeper `#EBE9E1` |
| Ink | `#141413` |
| Sage (bag) | `#4D6B53` |
| Dorm blue | `#1D4ED8` |
| Home ochre | `#B45309` |

White rounded cards, real app screens from `assets/screens/`, logo from `../assets/`. Clothes photos only from this unbranded set in `../public/samples/`: 1a, 1b, 1c, 1d, 2c, 3a, 3b, 3d, 3e, 5c, 6b, 7_acc_bag, acc_seed_2, bot_seed_1, foot_seed_4, out_seed_1, out_seed_2, out_seed_3, top_seed_2, top_seed_3 (all `.webp`). Underwear and socks appear only as the app's own drawn badges, never as photos.

## Chosen style: A, one phone, one question

`graphics/launch-a.png` is the reference and `graphics/kit.css` holds its colors, type and phone frame. Big tight ink headline, deep linen background, one real app screen in a plain black phone frame, few words, lots of room. Blue, ochre and sage color only the words that mean dorm, home and bag. No gradients, stickers, icon rows or feature pills.

Pieces are HTML pages rendered by `tools/render.mjs`, so `[LINK]` can be replaced everywhere at once. QR codes stay a dashed box marked "QR goes here" until the address exists.

Screens in `assets/screens/`: `closet-places` (every piece tagged Dorm, Home or Transit Bag), `closet`, `closet-bag`, `closet-laundry`, `pack`, `pack-selected` (3-Day Weekend chosen), `home`, `unpacked`, `fit-gen`, `outfits`, `lookbook`, `garment`, `settings`.
