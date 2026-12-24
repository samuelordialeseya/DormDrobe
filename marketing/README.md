# DormDrobe launch kit

Launch is Monday, January 18, 2027, if the [go/no-go checklist](calendar.md) passes.

| What | Where |
| --- | --- |
| Rules for every piece | [BRIEF.md](BRIEF.md) |
| Daily plan, and the Google Calendar file | [calendar.md](calendar.md), `calendar.csv` |
| Captions and replies | [messages.md](messages.md) |
| Messages to admins, orgs, dorm owners and testers | [outreach.md](outreach.md) |
| Feedback questions and how to count results | [feedback-form.md](feedback-form.md) |
| Launch, countdown, first day, stories, carousels | `graphics/*.png` |
| Poster, packing checklist, install guide | `print/*.pdf` |
| Packing, laundry and outfits videos with covers | `videos/` |
| Clean app screenshots | `assets/screens/` |

## Add the real address

Run these from the project folder in PowerShell, with your address in place of the example. The captions are text, so replace `[LINK]` there by hand. QR codes still have to be made and placed.

```powershell
$env:LINK = 'your-address-here'
```

```powershell
node marketing/tools/render.mjs
```

Link preview picture: run `node marketing/tools/render.mjs graphics/preview.html`, then copy `graphics/preview.png` to `../public/preview.png`.

## If the app's look changes

Build the app, retake the screens, then render again. `assets/screens/add.png` and the video footage are captured separately (`tools/video-capture.mjs`, then `tools/video-render.mjs`).

```powershell
node marketing/tools/screens.mjs
```
