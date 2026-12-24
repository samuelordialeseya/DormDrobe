// Renders the campaign pieces. Run from the project folder:
//   node marketing/tools/render.mjs                        every page in graphics/ and print/
//   node marketing/tools/render.mjs graphics/launch-a.html only the ones named
//   LINK=dormdrobe.example node marketing/tools/render.mjs puts the real address in place of [LINK]
// Each page says its size: <meta name="size" content="1080x1350">. Pages with
// <meta name="paper" content="A4"> become a PDF as well. Warns when text is cut off or too near the edge.
import {readdirSync, existsSync, readFileSync} from 'node:fs'
import {join, dirname, resolve} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const {LINK} = process.env
const named = process.argv.slice(2)
const files = named.length ? named : ['graphics', 'print'].filter(d => existsSync(join(root, d)))
  .flatMap(d => readdirSync(join(root, d)).filter(f => f.endsWith('.html')).map(f => d + '/' + f))
const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'msedge'})
await Promise.all(files.map(async file => {
  const path = join(root, file), html = readFileSync(path, 'utf8')
  const [width, height] = (html.match(/name="size" content="(\d+)x(\d+)"/) || [0, 1080, 1350]).slice(1).map(Number)
  const page = await browser.newPage({viewport: {width, height}})
  const missing = []
  page.on('requestfailed', r => missing.push(r.url()))
  await page.goto(pathToFileURL(path).href)
  await page.evaluate(async link => {
    if (link) {
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      while (walk.nextNode()) {
        const node = walk.currentNode, alone = node.data.trim() === '[LINK]'
        node.data = node.data.replaceAll('[LINK]', link)
        if (!alone) continue
        // A long address gets smaller instead of running into the phone.
        const box = node.parentElement, text = document.createRange()
        text.selectNodeContents(node); box.style.whiteSpace = 'nowrap'
        for (let size = parseFloat(getComputedStyle(box).fontSize); size > 16 && text.getBoundingClientRect().width > box.clientWidth + 1; size--) box.style.fontSize = size - 1 + 'px'
        if (text.getBoundingClientRect().width > box.clientWidth + 1) document.body.dataset.tight = 'The address is too long for its space'
      }
    }
    await document.fonts.ready
    await Promise.all([...document.images].map(i => i.decode().catch(() => {})))
  }, LINK)
  const notes = await page.evaluate(([w, h]) => {
    const out = document.body.dataset.tight ? [document.body.dataset.tight] : []
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walk.nextNode()) {
      if (!walk.currentNode.data.trim() || walk.currentNode.parentElement.closest('.phone,style,script')) continue
      const range = document.createRange(); range.selectNodeContents(walk.currentNode)
      for (const b of range.getClientRects()) if (b.left < 40 || b.right > w - 40 || b.top + b.height * .2 < 20 || b.bottom - b.height * .2 > h - 30) {
        out.push(`near or past the edge: "${walk.currentNode.data.trim().slice(0, 40)}"`); break
      }
    }
    return out
  }, [width, height])
  await page.screenshot({path: path.replace(/\.html$/, '.png')})
  if (/name="paper" content="A4"/.test(html)) await page.pdf({path: path.replace(/\.html$/, '.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true})
  console.log(file, `${width}x${height}`, ...[...missing.map(m => 'MISSING ' + m), ...notes].map(n => '\n  ' + n))
}))
await browser.close()
