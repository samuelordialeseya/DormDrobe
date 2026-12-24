// Visits every screen, checks accessibility and layout, and can save screenshots.
//   node tests/screens.mjs                          check at phone, small phone and desktop size
//   SHOTS=folder node tests/screens.mjs phone       also save pictures, one size only
//   REPORT=1 ...                                    list problems without failing
import {mkdir, readFile} from 'node:fs/promises'
import axe from 'axe-core'
import {chromium} from 'playwright-core'
import {backupOf, db, drive} from './helpers.mjs'
import {serve} from './server.mjs'

const sizes = {phone: [390, 844], small: [320, 568], desktop: [1366, 900]}
const {SHOTS, REPORT, FONT} = process.env
const wanted = process.argv.slice(2)
/** The app's one set of text sizes. */
const textSizes = [...(await readFile('src/theme/theme.ts', 'utf8')).split('FontSize = {')[1].split('}')[0].matchAll(/: (\d+)/g)].map(m => +m[1])
if (textSizes.length !== 8 || Math.min(...textSizes) < 11) throw Error('Text sizes: eight, none below 11')

/** Runs in the page: axe, plus things axe can't see in React Native Web output. */
async function inspect(textSizes) {
  const {violations} = await axe.run(document, {
    runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
    // One page that swaps screens: these expect a document per page.
    rules: {region: {enabled: false}, 'heading-order': {enabled: false}, 'page-has-heading-one': {enabled: false}},
  })
  const problems = violations.flatMap(v => v.nodes.map(n => `${v.id}: ${n.html.replace(/class="[^"]*"/g, '').slice(0, 110)} ${(n.any[0]?.message || '').slice(0, 130)}`))
  const shown = el => el.checkVisibility({opacityProperty: true, visibilityProperty: true}) && !el.closest('[aria-hidden=true]')
  const name = el => (el.getAttribute('aria-label') || el.innerText || el.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 40)
  const dialog = [...document.querySelectorAll('[aria-modal=true]')].filter(shown).pop()
  // Where a finger lands counts, not how big the control looks.
  const reach = (el, box) => [[0, -15], [0, 15], [-11, 0], [11, 0]].every(([x, y]) => {
    const hit = document.elementFromPoint(box.x + box.width / 2 + x, box.y + box.height / 2 + y)
    // Anything outside the control's own row is a bar floating over it.
    return !hit || el.contains(hit) || !el.parentElement.contains(hit)
  })
  for (const el of (dialog || document).querySelectorAll('[tabindex="0"],button,a,input,textarea')) {
    if (!shown(el) || el.matches('[role=dialog],[role=alertdialog]') || !el.childNodes.length && !el.matches('input,textarea')) continue
    const box = el.getBoundingClientRect()
    if (!box.width || box.right < 1 || box.left > innerWidth) continue
    if (!name(el)) problems.push(`no-name: ${el.outerHTML.replace(/class="[^"]*"/g, '').slice(0, 90)}`)
    if (el.matches('div[tabindex="0"]') && !el.getAttribute('role') && getComputedStyle(el).cursor === 'pointer') problems.push(`no-role: "${name(el)}"`)
    const middle = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    if (middle && el.contains(middle) && !reach(el, box) && !el.matches('article a, article summary')) problems.push(`small-target: "${name(el)}" ${Math.round(box.width)}x${Math.round(box.height)}`)
  }
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (texts.nextNode()) {
    const el = texts.currentNode.parentElement
    // Labels drawn inside garment badges scale with the badge.
    if (!texts.currentNode.data.trim() || !shown(el) || el.closest('.sr, [data-testid=garment-badge]')) continue
    const size = parseFloat(getComputedStyle(el).fontSize)
    if (!textSizes.includes(size)) problems.push(`text-size: ${size}px "${name(el)}"`)
  }
  // iPhones zoom in on fields smaller than 16
  for (const el of document.querySelectorAll('input:not([type=file]),textarea')) {
    const size = parseFloat(getComputedStyle(el).fontSize)
    if (shown(el) && (size < 16 || !textSizes.includes(size))) problems.push(`field-size: ${size}px "${name(el)}"`)
  }
  if (document.documentElement.scrollWidth > innerWidth) problems.push('sideways-scroll')
  return [...new Set(problems)]
}

/** Marks one bagged piece worn, so unpacking has a question to ask. */
async function dirtyBag(page) {
  const items = await db.items(page)
  items.find(i => i.location === 'in_transit_bag').status = 'worn'
  await db.put(page, {clothing: items})
}

const screens = [
  ...['support', 'about', 'licenses'].map(page => [`page-${page}`, async a => { await a.page.goto(`${a.origin}/${page}`) }]),
  ['welcome', async a => { await a.page.goto(a.origin); await a.page.locator('#start').waitFor() }],
  ['home', async a => { await a.page.locator('#start').click(); await a.page.getByRole('tab', {name: 'Home'}).waitFor() }],
  ['home-bag', async a => { await dirtyBag(a.page); await a.reload(); await a.page.getByText('Unpack here').click() }, a => a.text('Cancel').click()],
  ['closet', a => a.tab('Closet')],
  ['closet-laundry', a => a.page.getByRole('tab', {name: /^Laundry|^Worn/}).click()],
  ['closet-bag', a => a.page.getByRole('tab', {name: /Bag/}).click()],
  ['closet-filter', async a => {
    await a.page.getByRole('tab', {name: /^All/}).click()
    await a.page.getByRole('button', {name: 'Filter', exact: true}).click()
    await a.page.getByRole('dialog').getByText('Tops', {exact: true}).click()
  }, a => a.page.keyboard.press('Escape')],
  ['closet-filtered', async a => { await a.page.getByLabel('Remove filter Tops').waitFor() }, a => a.page.getByLabel('Remove filter Tops').click()],
  ['closet-no-match', async a => {
    await a.page.getByRole('tab', {name: /^All/}).click()
    await a.page.getByLabel('Search closet').click()
    await a.page.getByPlaceholder(/^Search by/).fill('zzzz')
  }, async a => { await a.text('Reset filters').click() }],
  ['garment', async a => { await a.page.getByText('White Uniqlo Tee #1').first().click() },
    async a => { await a.page.keyboard.press('Escape') }],
  ['garment-unsaved', async a => {
    await a.page.getByText('White Uniqlo Tee #1').first().click()
    await a.page.getByRole('dialog').getByRole('button', {name: 'Worn', exact: true}).click()
    await a.page.getByRole('button', {name: 'Close', exact: true}).click()
    await a.page.getByRole('alertdialog').waitFor()
  }, async a => {
    // Escape closes only the question; the sheet and the change stay.
    await a.page.keyboard.press('Escape')
    await a.page.getByRole('alertdialog').waitFor({state: 'detached'})
    await a.page.getByRole('button', {name: 'Worn', exact: true, pressed: true}).waitFor()
    await a.reload(); await a.tab('Closet')
  }],
  ['rewear', async a => { await a.page.getByRole('tab', {name: /^Laundry/}).click(); await a.page.getByText('Wear again', {exact: true}).first().click() },
    async a => { await a.page.keyboard.press('Escape') }],
  ['pack', async a => { await a.page.getByLabel('Pack bag').click(); await a.page.getByText(/^Select all/).click() }],
  ['pack-discard', a => a.text('Cancel').click(), a => a.answer('Discard')],
  ['add', async a => { await a.page.getByLabel('Add clothing').click() }],
  ['add-discard', async a => { await a.page.getByPlaceholder(/Airism/).fill('Draft'); await a.page.getByRole('button', {name: 'Close', exact: true}).last().click() },
    a => a.answer('Discard')],
  ['outfits', a => a.tab('Outfits')],
  ['fit-gen', async a => { await a.text('Fit Gen').click(); await a.text('Shuffle').click(); await a.page.waitForTimeout(400) }],
  ['fit-gen-choose', a => a.page.getByRole('button', {name: /^Top:/}).click(), a => a.page.keyboard.press('Escape')],
  ['fit-gen-add', a => a.page.getByLabel('Add to this outfit').click(), async a => {
    for (const extra of ['Jacket', 'Accessory', 'Socks', 'Underwear']) {
      if (extra !== 'Jacket') await a.page.getByLabel('Add to this outfit').click()
      await a.page.getByRole('dialog').getByText(extra, {exact: true}).click(); await a.page.waitForTimeout(400)
    }
  }],
  ['fit-gen-all', async a => { await a.page.getByRole('button', {name: /^Underwear:/}).waitFor() }],
  ['fit-gen-filter', a => a.page.getByRole('button', {name: /^Filter: /}).filter({visible: true}).click(), a => a.page.keyboard.press('Escape')],
  ['fit-gen-save', a => a.text('Save').click(), async a => { await a.page.keyboard.press('Escape') }],
  ['lookbook', async a => { await a.page.getByLabel('Close Fit Gen').click(); await a.page.getByText(/^Lookbook/).first().click() }],
  ['wear-log', async a => { await a.page.getByText('Wear This').first().click(); await a.page.getByText(/^Wear Log/).first().click() },
    // The message with Undo briefly covers the bottom of the next screen.
    a => a.page.getByRole('status').waitFor({state: 'hidden', timeout: 10000})],
  ['guided', async a => {
    await a.page.getByRole('tab', {name: 'Get Dressed'}).click()
    await a.text('Guided Fit').click()
  }],
  ['guided-pick', async a => {
    await a.text('Continue').click()
    await a.text('Clean Only').click() // shows worn pieces too
  }],
  ['guided-review', async a => {
    while (!await a.text('Wear Today').isVisible()) {
      await a.page.getByText(/^(Continue|Review Outfit)$/).last().click()
      await a.page.waitForTimeout(300)
    }
    if (!await a.text('Rainy Day').isVisible()) await a.text('Save to Lookbook').click()
    await a.text('Rainy Day').scrollIntoViewIfNeeded()
  }, async a => { await a.reload() }],
  ['settings', a => a.tab('Settings')],
  ['settings-rename', a => a.page.getByRole('button', {name: /^Home/}).filter({visible: true}).click(), a => a.page.keyboard.press('Escape')],
  ['settings-pieces', a => a.text('Pieces').click(), a => a.page.keyboard.press('Escape')],
  ['settings-restore', a => a.pickBackup(backupOf([])), a => a.answer('Cancel')],
  ['settings-end', async a => { const {width, height} = a.page.viewportSize(); await a.page.mouse.move(width / 2, height / 2); await a.page.mouse.wheel(0, 5000) }],
  ['settings-delete', a => a.text('Delete All Local Data').click(), a => a.answer('Cancel')],
  ['empty-home', async a => { await a.restore(backupOf([])); await a.tab('Home') },
    a => a.page.getByRole('status').waitFor({state: 'hidden', timeout: 10000})],
  ['empty-closet', a => a.tab('Closet')],
  ['empty-outfits', a => a.tab('Outfits')],
]

const server = await serve()
const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'msedge'})
let total = 0
await Promise.all(Object.entries(sizes).filter(([size]) => !wanted.length || wanted.includes(size)).map(async ([size, [width, height]]) => {
  // Reduced motion makes pictures repeatable.
  const context = await browser.newContext({viewport: {width, height}, reducedMotion: 'reduce'})
  // FONT=Arial gives the text sizes of Linux, where GitHub runs this.
  if (FONT) await context.addInitScript(font => addEventListener('DOMContentLoaded', () => {
    document.head.append(Object.assign(document.createElement('style'), {textContent: `*{font-family:${font}!important}`}))
  }), FONT)
  const page = await context.newPage()
  const app = Object.assign(drive(page, server.origin), {origin: server.origin})
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  if (SHOTS) await mkdir(`${SHOTS}/${size}`, {recursive: true})
  const lines = []
  for (const [name, open, leave] of screens) {
    try {
      await open(app)
      await page.waitForTimeout(550)
      if (SHOTS) await page.screenshot({path: `${SHOTS}/${size}/${name}.png`})
      await page.evaluate(axe.source)
      const problems = [...await page.evaluate(inspect, textSizes), ...errors.splice(0).map(e => 'console: ' + e.slice(0, 160))]
      total += problems.length
      lines.push(`${problems.length ? 'FAIL' : 'PASS'} ${size} ${name}` + problems.map(p => '\n     ' + p).join(''))
    } catch (error) {
      total++
      lines.push(`FAIL ${size} ${name}\n     could not open: ${error.message.split('\n').slice(0, 4).join(' ')}`)
    }
    try { await leave?.(app); await page.waitForTimeout(250) } catch (error) {
      total++
      lines.push(`FAIL ${size} ${name}\n     could not leave: ${error.message.split('\n')[0]}`)
      await page.reload(); await page.waitForTimeout(800)
    }
  }
  console.log(lines.join('\n'))
  await context.close()
}))
await browser.close()
await server.close()
console.log(`${total} problems`)
if (total && !REPORT) process.exitCode = 1
