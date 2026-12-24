// Films the real app for the launch videos, one still per video frame. Run from the project folder:
//   DIST_DIR=dist node marketing/tools/video-capture.mjs packing
// The page clock is stopped and moved 1/30 s at a time, so every transition is captured whole.
// Stills and tap positions go to VIDEO_TMP (default: a dormdrobe-video folder in the system temp folder).
import {mkdirSync, rmSync, writeFileSync} from 'node:fs'
import {writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {demo} from './demo.mjs'
import {backupOf, db} from '../../tests/helpers.mjs'
import {videos, FPS} from './video-scripts.mjs'

const TMP = process.env.VIDEO_TMP || join(tmpdir(), 'dormdrobe-video')

/** Runs in the app before it loads: smooth scrolling follows the stopped clock, and Fit Gen's dice repeat between takes. */
function steady(seed) {
  let s = seed
  Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const jump = Element.prototype.scrollTo
  const glide = function (a, b) {
    const o = typeof a === 'object' ? a : {left: a, top: b}
    if (o?.behavior !== 'smooth') return jump.call(this, a, b)
    const from = [this.scrollLeft, this.scrollTop], to = [o.left ?? from[0], o.top ?? from[1]], start = Date.now()
    const snap = this.style.scrollSnapType, run = this.__run = {}
    this.style.scrollSnapType = 'none'
    const step = () => {
      if (this.__run !== run) return
      const p = Math.min(1, (Date.now() - start) / 420), e = 1 - (1 - p) ** 3
      jump.call(this, {left: from[0] + (to[0] - from[0]) * e, top: from[1] + (to[1] - from[1]) * e, behavior: 'instant'})
      if (p < 1) requestAnimationFrame(step); else this.style.scrollSnapType = snap
    }
    requestAnimationFrame(step)
  }
  Element.prototype.scrollTo = glide
  Element.prototype.scroll = glide
}

for (const name of process.argv.slice(2)) {
  const v = videos[name], dir = join(TMP, name, 'app')
  rmSync(dir, {recursive: true, force: true}); mkdirSync(dir, {recursive: true})
  const {app, page, close} = await demo({reducedMotion: 'no-preference', viewport: v.view, deviceScaleFactor: 3})
  try {
    await page.addInitScript(steady, v.seed ?? 1)
    // Same unbranded clothes as demo.mjs, placed for this story
    const by = Object.fromEntries((await db.items(page)).map(i => [i.id.replace('demo-', ''), i]))
    const items = v.closet.map(([id, location, status = 'clean', name]) => ({...by[id], ...(name && {name}), location, status, wearCount: status === 'worn' ? 1 : 0, lastWornAt: status === 'clean' ? null : '2027-01-20T08:00:00Z'}))
    await app.restore(backupOf(items, {locationNames: {batangas_dorm: 'Dorm', calamba_home: 'Home', in_transit_bag: 'Transit Bag'}, savedOutfits: v.outfits || []}))
    await app.reload()
    await v.ready({app, page})
    await page.waitForTimeout(900)
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1500))
    const cdp = await page.context().newCDPSession(page)
    const taps = [], todo = v.taps.map(t => ({...t})), frames = Math.round(v.appEnds * FPS)
    let held = null
    const started = Date.now()
    for (let f = 0; f < frames; f++) {
      if (held && f >= held) { await page.mouse.up(); held = null; await page.mouse.move(1, 1); await page.waitForTimeout(40) }
      const next = todo[0]
      if (next && f === Math.round(next.at * FPS)) {
        todo.shift()
        const target = next.on(page), box = await target.boundingBox()
        if (!box) throw Error(`${name}: nothing to tap at ${next.at}s`)
        const x = box.x + box.width * (next.x ?? .5), y = box.y + box.height * (next.y ?? .5)
        taps.push({at: next.at, x, y})
        await page.mouse.move(x, y); await page.mouse.down(); held = f + 3
      }
      await page.clock.runFor(Math.round((f + 1) * 1000 / FPS) - Math.round(f * 1000 / FPS))
      // CSS animations run on the browser's own clock, so step them by hand
      await page.evaluate(ms => { for (const a of document.getAnimations()) {
        if (a.__at === undefined) { a.pause(); a.__at = 0 }
        a.__at += ms
        const end = a.effect.getComputedTiming().endTime
        if (a.__at >= end) a.finish(); else a.currentTime = a.__at
      } }, 1000 / FPS)
      const {data} = await cdp.send('Page.captureScreenshot', {format: 'jpeg', quality: 97, optimizeForSpeed: true})
      await writeFile(join(dir, String(f).padStart(4, '0') + '.jpg'), Buffer.from(data, 'base64'))
    }
    writeFileSync(join(TMP, name, 'taps.json'), JSON.stringify(taps))
    console.log(name, frames, 'app stills in', Math.round((Date.now() - started) / 1000) + 's', JSON.stringify(taps.map(t => [t.at, Math.round(t.x), Math.round(t.y)])))
  } catch (e) {
    await page.screenshot({path: join(TMP, name + '-stopped.png')}).catch(() => {})
    console.log('STOPPED', name, e.message); process.exitCode = 1
  }
  await close()
}
