// Turns the stills from video-capture.mjs into marketing/videos/<name>.mp4 and <name>.png (the cover).
//   node marketing/tools/video-render.mjs packing laundry outfits
//   LINK=dormdrobe.example node marketing/tools/video-render.mjs packing   puts the real address on the end card
// ONLY=frames or ONLY=encode does half the work. Needs ffmpeg on the PATH.
import {execFileSync} from 'node:child_process'
import {mkdirSync, readFileSync, rmSync} from 'node:fs'
import {writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join, dirname, resolve} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {videos, FPS} from './video-scripts.mjs'

const here = dirname(fileURLToPath(import.meta.url)), OUT = resolve(here, '../videos')
const TMP = process.env.VIDEO_TMP || join(tmpdir(), 'dormdrobe-video'), {LINK, ONLY} = process.env
mkdirSync(OUT, {recursive: true})

async function frames(name, browser) {
  const {ready, taps, closet, ...v} = videos[name], dir = join(TMP, name, 'frames'), total = Math.round(v.ends * FPS)
  rmSync(dir, {recursive: true, force: true}); mkdirSync(dir, {recursive: true})
  v.touches = JSON.parse(readFileSync(join(TMP, name, 'taps.json')))
  v.stills = pathToFileURL(join(TMP, name, 'app')).href + '/'
  let next = 0
  await Promise.all(Array.from({length: 4}, async (_, worker) => {
    const page = await browser.newPage({viewport: {width: 1080, height: 1920}})
    await page.goto(pathToFileURL(join(here, 'video-compose.html')).href)
    const fit = await page.evaluate(([v, link]) => setup(v, link), [v, LINK])
    if (!worker) {
      console.log(name, JSON.stringify(fit))
      await page.evaluate(at => seek(1, at), v.cover)
      await page.screenshot({path: join(OUT, name + '.png')})
    }
    const cdp = await page.context().newCDPSession(page)
    while (next < total) {
      const f = next++
      await page.evaluate(t => seek(t), f / FPS)
      const {data} = await cdp.send('Page.captureScreenshot', {format: 'png', optimizeForSpeed: true})
      await writeFile(join(dir, String(f).padStart(4, '0') + '.png'), Buffer.from(data, 'base64'))
    }
    await page.close()
  }))
  console.log(name, total, 'frames')
}

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(videos)
if (ONLY !== 'encode') {
  const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'msedge'})
  for (const name of names) await frames(name, browser)
  await browser.close()
}
if (ONLY !== 'frames') for (const name of names) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', join(TMP, name, 'frames', '%04d.png'),
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-profile:v', 'high',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', '-an', join(OUT, name + '.mp4')], {stdio: 'inherit'})
  console.log(name + '.mp4')
}
