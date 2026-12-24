import {chromium} from 'playwright-core'
import {serve} from './server.mjs'

export const item = (id, name, extra = {}) => ({
  id, name, category: 'tops', color: 'White', brand: null, location: 'batangas_dorm',
  status: 'clean', wearCount: 0, imageUrl: null, isUniformWhiteTee: false, lastWornAt: null,
  notes: '', createdAt: '2026-01-01T00:00:00.000Z', ...extra,
})
export const outfit = (id, slots = {}) => ({
  id, name: id, topId: '', bottomId: '', tags: [], createdAt: '2026-01-01T00:00:00.000Z', lastWornAt: null, ...slots,
})
export const backupOf = (items, extra = {}) =>
  ({app: 'DormDrobe', version: '1.0.0', items, savedOutfits: [], wearHistory: [], ...extra})
/** 1×1 pictures standing in for photos the user took. */
export const photoB = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
export const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

/** Reads or writes DormDrobe's IndexedDB records directly, bypassing the app. */
export const db = {
  put: (page, records) => page.evaluate(records => new Promise((done, fail) => {
    const open = indexedDB.open('DormDrobeDB', 1)
    open.onsuccess = () => {
      const tx = open.result.transaction('wardrobe_store', 'readwrite')
      for (const [key, value] of Object.entries(records)) {
        tx.objectStore('wardrobe_store').put(typeof value === 'string' ? value : JSON.stringify(value), '@dormdrobe/' + key)
      }
      tx.oncomplete = () => { open.result.close(); done() }
      tx.onabort = () => fail(tx.error)
    }
  }), records),
  get: (page, key) => page.evaluate(key => new Promise(done => {
    const open = indexedDB.open('DormDrobeDB', 1)
    open.onsuccess = () => {
      const request = open.result.transaction('wardrobe_store').objectStore('wardrobe_store').get('@dormdrobe/' + key)
      request.onsuccess = () => { open.result.close(); done(request.result) }
    }
  }), key),
  /** Separately stored photos, by the reference the clothing list uses. */
  photos: page => page.evaluate(() => new Promise(done => {
    const open = indexedDB.open('DormDrobeDB', 1)
    open.onsuccess = () => {
      const store = open.result.transaction('wardrobe_store').objectStore('wardrobe_store')
      const range = IDBKeyRange.bound('@dormdrobe/photo/', '@dormdrobe/photo/\uffff')
      const keys = store.getAllKeys(range), values = store.getAll(range)
      values.onsuccess = () => {
        open.result.close()
        done(Object.fromEntries(keys.result.map((key, i) => [key.slice('@dormdrobe/photo/'.length), values.result[i]])))
      }
    }
  })),
  /** The clothing list as the app sees it, with each photo in place. */
  items: async page => {
    const photos = await db.photos(page)
    return JSON.parse(await db.get(page, 'clothing')).map(i => ({...i, imageUrl: photos[i.imageUrl] ?? i.imageUrl}))
  },
}

/**
 * Reloads once browser history is still. Closing a question or sheet gives back its history
 * entry a moment later, and a move that lands during a reload cancels it.
 */
export async function reload(page) {
  await page.evaluate(() => new Promise(done => {
    let timer = setTimeout(done, 200)
    addEventListener('popstate', () => { clearTimeout(timer); timer = setTimeout(done, 200) })
  }))
  await page.reload()
}

/** Wraps a page with the handful of things every test does. */
export function drive(page, origin) {
  page.setDefaultTimeout(8000)
  const app = {
    page,
    text: label => page.getByText(label, {exact: true}).last(),
    tab: async name => { await page.getByRole('tab', {name}).click(); await page.waitForTimeout(350) },
    async start() {
      await page.goto(origin)
      await page.locator('#start, [role=tab]').filter({visible: true}).first().waitFor()
      if (await page.locator('#start').isVisible()) await page.locator('#start').click()
      await page.getByRole('tab', {name: 'Home'}).waitFor()
      return app
    },
    async reload() { await reload(page); await page.getByRole('tab', {name: 'Home'}).waitFor() },
    /** Starts the app with exactly these records stored. */
    async seed(records) { await app.start(); await db.put(page, records); await app.reload(); return app },
    /** Answers a question, which ignores taps for its first moment. */
    async answer(label) {
      const question = page.getByRole('alertdialog')
      await question.waitFor(); await page.waitForTimeout(600)
      await question.getByText(label, {exact: true}).click()
    },
    /** Picks a backup file in Settings, which asks before replacing anything. */
    async pickBackup(data) {
      await app.tab('Settings')
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), app.text('Restore from Backup').click()])
      const text = typeof data === 'string' ? data : JSON.stringify(data)
      await chooser.setFiles({name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text)})
      await page.getByRole('alertdialog').waitFor()
    },
    async restore(data) {
      await app.pickBackup(data)
      await app.answer('Restore')
      // It closes as the result is shown. Until then, an earlier result may still be up.
      await page.getByRole('alertdialog').waitFor({state: 'detached'})
      const message = page.getByText(/^(Restored \d+ garments?|Restore failed)/).last()
      await message.waitFor()
      return message.innerText()
    },
    async exported() {
      await app.tab('Settings')
      const [file] = await Promise.all([page.waitForEvent('download'), app.text('Export Backup').click()])
      const chunks = []
      for await (const chunk of await file.createReadStream()) chunks.push(chunk)
      return Buffer.concat(chunks).toString()
    },
  }
  return app
}

/**
 * Runs named tests side by side, each in a clean browser profile, and exits
 * non-zero if any fail. Pass names on the command line to run only those.
 */
export async function run(suite, tests, {parallel = 4} = {}) {
  const server = await serve()
  const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'msedge'})
  const wanted = process.argv.slice(2)
  const waiting = Object.entries(tests).filter(([name]) => !wanted.length || wanted.some(w => name.includes(w)))
  let failed = 0
  await Promise.all(Array.from({length: parallel}, async () => {
    for (let next; (next = waiting.shift());) {
      const [name, test] = next
      const context = await browser.newContext({viewport: {width: 390, height: 844}})
      const outside = []
      context.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(server.origin)) outside.push(r.url()) })
      try {
        await test({
          context, server,
          allowOutside: () => { outside.push = () => 0 },
          open: async () => drive(await context.newPage(), server.origin),
        })
        if (outside.length) throw Error('Contacted another server: ' + outside[0])
        console.log(`PASS ${suite}: ${name}`)
      } catch (error) {
        failed++
        console.log(`FAIL ${suite}: ${name}\n     ${String(error.message).split('\n').slice(0, 12).join('\n     ')}`)
      }
      await context.close()
    }
  }))
  await browser.close()
  await server.close()
  if (failed) { console.log(`${failed} failed`); process.exitCode = 1 }
}
