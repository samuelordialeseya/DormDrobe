// Photos live in their own records. Older wardrobes are converted once, at launch.
import assert from 'node:assert/strict'
import {backupOf, db, item, photo, photoB, run} from './helpers.mjs'

const names = async page => (await db.items(page)).map(i => i.name)
const list = async page => JSON.parse(await db.get(page, 'clothing'))
const old = [item('1', 'Shirt One', {imageUrl: photo}), item('2', 'Shirt Two', {imageUrl: photoB}), item('3', 'No photo')]
/** Fails when the list still holds a photo, or a photo is missing or left over. */
async function assertSplit(page, count) {
  const text = await db.get(page, 'clothing')
  assert.ok(!text.includes('data:'), 'a photo is still inside the clothing list')
  const used = new Set(JSON.parse(text).map(i => i.imageUrl).filter(u => u?.startsWith('photo:')))
  assert.deepEqual(Object.keys(await db.photos(page)).sort(), [...used].sort())
  assert.equal(used.size, count)
}
const wear = async (app, index = 0) => {
  await app.tab('Closet')
  await app.page.getByText('Wear', {exact: true}).nth(index).click({force: true})
  await app.page.waitForTimeout(400)
}
/** Counts what each save writes. */
const watchWrites = page => page.evaluate(() => {
  const put = IDBObjectStore.prototype.put
  window.writes = []
  IDBObjectStore.prototype.put = function (value, key) { window.writes.push(key); return put.call(this, value, key) }
})
const photoWrites = page => page.evaluate(() => window.writes.splice(0).filter(k => k.startsWith('@dormdrobe/photo/')).length)
/** Stops photo records being written, as when the device is out of space. */
const refusePhotos = page => page.addInitScript(() => {
  const put = IDBObjectStore.prototype.put
  IDBObjectStore.prototype.put = function (value, key) {
    if (!sessionStorage.space && String(key).startsWith('@dormdrobe/photo/')) {
      this.transaction.abort()
      throw new DOMException('Full', 'QuotaExceededError')
    }
    return put.call(this, value, key)
  }
})
const visiblePhoto = (page, src) => page.waitForFunction(src => [...document.images].some(i => i.src === src && i.naturalWidth), src)

await Promise.all([run('photos', {
  async 'an older wardrobe is converted once and keeps every photo'({open}) {
    const app = await (await open()).seed({clothing: old})
    await assertSplit(app.page, 2)
    assert.deepEqual(await db.items(app.page), old)
    await app.tab('Closet')
    await visiblePhoto(app.page, photo)
    const before = await db.get(app.page, 'revision')
    await app.reload()
    assert.equal(await db.get(app.page, 'revision'), before)
    assert.deepEqual(await db.items(app.page), old)
  },

  async 'wearing a piece writes no photos'({open}) {
    const app = await (await open()).seed({clothing: old})
    await watchWrites(app.page)
    await wear(app)
    assert.equal((await db.items(app.page))[0].status, 'worn')
    assert.equal(await photoWrites(app.page), 0)
    await assertSplit(app.page, 2)
  },

  async 'without space for converting, the old layout keeps working and is retried'({open}) {
    const app = await open()
    await refusePhotos(app.page)
    await app.seed({clothing: old})
    assert.deepEqual(await list(app.page), old)
    assert.equal(await app.page.locator('#notice').isVisible(), false)
    await wear(app)
    const [first, second] = await list(app.page)
    assert.deepEqual([first.status, first.imageUrl, second.imageUrl], ['worn', photo, photoB])
    await app.page.evaluate(() => { sessionStorage.space = '1' })
    await app.reload()
    await assertSplit(app.page, 2)
    assert.equal((await db.items(app.page))[0].status, 'worn')
  },

  async 'closing the app during conversion loses nothing'({open}) {
    const app = await open()
    // Stall the conversion after its first photo, then close the page on it.
    await app.start()
    await db.put(app.page, {clothing: old})
    await app.page.addInitScript(() => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (value, key) {
        const request = put.call(this, value, key)
        if (String(key).startsWith('@dormdrobe/photo/')) {
          window.converting = true
          const spin = () => { this.get('x').onsuccess = spin } // keeps the transaction open
          spin()
        }
        return request
      }
    })
    await app.page.reload()
    await app.page.waitForFunction(() => window.converting)
    await app.page.close()
    const again = await (await open()).start()
    await assertSplit(again.page, 2)
    assert.deepEqual(await db.items(again.page), old)
  },

  async 'two tabs opening an older wardrobe together both work'({open}) {
    const a = await (await open()).start(), b = await (await open()).start(), c = await open()
    await db.put(a.page, {clothing: old})
    await Promise.all([a.reload(), b.reload(), c.start()])
    await assertSplit(a.page, 2)
    assert.deepEqual(await db.items(a.page), old)
    await wear(b)
    await wear(a, 0)
    assert.deepEqual((await db.items(a.page)).map(i => i.status), ['worn', 'worn', 'clean'])
    await assertSplit(a.page, 2)
  },

  async 'copies share one photo, and undoing a delete brings it back'({open}) {
    const app = await (await open()).seed({clothing: [old[0], item('4', 'Same photo', {imageUrl: photo})]})
    await assertSplit(app.page, 1)
    const remove = async name => {
      await app.tab('Closet')
      await app.page.getByText(name).first().click()
      await app.page.getByRole('dialog').getByText('Delete', {exact: true}).click()
      await app.page.waitForTimeout(500)
    }
    await remove('Same photo')
    await assertSplit(app.page, 1) // still used by the other piece
    await remove('Shirt One')
    await assertSplit(app.page, 0)
    await app.text('Undo').click()
    await app.page.waitForTimeout(400)
    await assertSplit(app.page, 1)
    await app.reload()
    assert.equal((await db.items(app.page))[0].imageUrl, photo)
  },

  async 'a damaged clothing list keeps its photos for repair and exports them'({open}) {
    const app = await (await open()).seed({clothing: old})
    const text = await db.get(app.page, 'clothing')
    await db.put(app.page, {clothing: text.slice(0, -20)})
    await app.reload()
    assert.deepEqual(await names(app.page), [])
    assert.equal(Object.keys(await db.photos(app.page)).length, 2)
    assert.match(await app.restore(backupOf([item('n', 'New')])), /^Restored 1/)
    assert.equal(Object.keys(await db.photos(app.page)).length, 2)
    const kept = JSON.parse(await app.exported()).unreadableRecords['@dormdrobe/clothing.unreadable']
    assert.ok(kept.includes(photo) && kept.includes(photoB))
  },

  async 'a photo record that is gone is reported, not hidden'({open}) {
    const app = await (await open()).seed({clothing: [item('1', 'Shirt One', {imageUrl: 'photo:gone'})]})
    await app.page.getByText(/couldn't be read/).waitFor()
    assert.deepEqual(await names(app.page), ['Shirt One'])
    assert.match(await db.get(app.page, 'clothing.unreadable'), /photo:gone/)
  },

  async 'backups hold the photos themselves and replace stored ones'({open}) {
    const app = await (await open()).seed({clothing: old})
    const text = await app.exported()
    assert.deepEqual(JSON.parse(text).items, old)
    await app.restore(backupOf([item('n', 'New', {imageUrl: photoB})]))
    await assertSplit(app.page, 1)
    assert.match(await app.restore(text), /^Restored 3/)
    await assertSplit(app.page, 2)
    assert.deepEqual(await db.items(app.page), old)
  },

  async 'restoring in an outdated tab stores every photo it needs'({open}) {
    const a = await open()
    await a.page.addInitScript(() => { delete window.BroadcastChannel })
    await a.seed({clothing: old})
    const text = await a.exported()
    const b = await (await open()).start()
    await b.restore(backupOf([])) // removes the photos tab A knows as stored
    await a.restore(text)
    await assertSplit(a.page, 2)
    assert.deepEqual(await db.items(a.page), old)
  },

  async 'Add Item waits for a photo to load, ignores outdated ones, recovers from errors and keeps it after reload'({open}) {
    const app = await open(), {page} = app
    await page.addInitScript(() => {
      const decode = HTMLImageElement.prototype.decode
      window.__delayDecodes = false
      window.__pendingDecodes = []
      HTMLImageElement.prototype.decode = function (...args) {
        if (window.__delayDecodes && /^(data:image\/|blob:)/.test(this.src)) {
          return new Promise((resolve, reject) => {
            window.__pendingDecodes.push({resolve: () => decode.apply(this, args).then(resolve, reject), reject})
          })
        }
        return decode.apply(this, args)
      }
    })
    await app.seed({clothing: []})
    await app.tab('Closet')
    await page.getByLabel('Add clothing').click()
    await page.getByPlaceholder(/Airism/).fill('Loaded Shirt')

    const makeJpeg = (bg, fg) => page.evaluate(([bg, fg]) => {
      const canvas = Object.assign(document.createElement('canvas'), {width: 300, height: 300})
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = bg; ctx.fillRect(0, 0, 300, 300)
      if (fg) { ctx.fillStyle = fg; ctx.fillRect(75, 75, 150, 150) }
      return canvas.toDataURL('image/jpeg', 0.92).split(',')[1]
    }, [bg, fg])
    const pick = async (from, name, buffer) => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), app.text(from).click()])
      await chooser.setFiles({name, mimeType: 'image/jpeg', buffer})
    }
    const red = Buffer.from(await makeJpeg('#d92626'), 'base64')
    const green = Buffer.from(await makeJpeg('#1f9d55'), 'base64')
    const square = Buffer.from(await makeJpeg('#f2efe9', '#1d4ed8'), 'base64')
    const centerColor = src => page.evaluate(async src => {
      const img = new Image(); img.src = src; await img.decode()
      const ctx = Object.assign(document.createElement('canvas'), {width: 20, height: 20}).getContext('2d')
      ctx.drawImage(img, 0, 0, 20, 20)
      return [...ctx.getImageData(10, 10, 1, 1).data]
    }, src)

    // Hold the first photo load: Save is disabled and shows progress
    await page.evaluate(() => { window.__delayDecodes = true })
    await pick('Choose Gallery', 'red.jpg', red)
    const loadingSave = page.getByRole('button', {name: 'Loading photo…'})
    await loadingSave.waitFor()
    assert.equal(await loadingSave.getAttribute('aria-disabled'), 'true', 'Save is disabled while photo loads')
    await loadingSave.click({force: true})
    await page.waitForTimeout(250)
    assert.equal((await db.items(page)).length, 0, 'cannot save before photo finishes loading')

    // Pick a newer photo while the first is still loading, then let the older one finish
    await page.evaluate(() => { window.__delayDecodes = false })
    await pick('Choose Gallery', 'green.jpg', green)
    await app.text('Remove Background').waitFor()
    await page.getByRole('button', {name: 'Save to Wardrobe'}).waitFor()
    await page.evaluate(() => { window.__pendingDecodes.splice(0).forEach(p => p.resolve()) })
    await page.waitForTimeout(250)
    const previewSrc = await page.getByRole('dialog', {name: 'Add Item'}).locator('img').first().getAttribute('src')
    const [r, g] = await centerColor(previewSrc)
    assert.ok(g > r + 40, `newer green photo stays selected (got rgb ${r},${g})`)

    // A failed import shows a warning, keeps the existing photo and restores controls
    await pick('Change', 'broken.jpg', Buffer.from('not a picture'))
    await page.getByText(/can't open that photo/).waitFor()
    assert.equal(await page.getByRole('button', {name: 'Loading photo…'}).count(), 0)
    assert.equal(await page.getByRole('button', {name: 'Save to Wardrobe'}).getAttribute('aria-disabled'), null)
    const afterFailSrc = await page.getByRole('dialog', {name: 'Add Item'}).locator('img').first().getAttribute('src')
    assert.equal(afterFailSrc, previewSrc, 'existing photo stays after failed import')

    // Background removal disables Save while running, and the saved cutout survives reload
    await pick('Change', 'square.jpg', square)
    await app.text('Remove Background').waitFor()
    await page.evaluate(() => { window.__delayDecodes = true })
    await app.text('Remove Background').click()
    const removingSave = page.getByRole('button', {name: 'Removing background…'})
    await removingSave.waitFor()
    assert.equal(await removingSave.getAttribute('aria-disabled'), 'true', 'Save is disabled while removing background')
    await removingSave.click({force: true})
    await page.waitForTimeout(200)
    assert.equal((await db.items(page)).length, 0, 'cannot save while removing background')
    await page.evaluate(() => {
      window.__delayDecodes = false
      window.__pendingDecodes.splice(0).forEach(p => p.resolve())
    })
    await app.text('Try Again').waitFor()
    const saveBtn = page.getByRole('button', {name: 'Save to Wardrobe'})
    await saveBtn.waitFor()
    assert.equal(await saveBtn.getAttribute('aria-disabled'), null)
    await saveBtn.click()
    await page.waitForTimeout(500)

    const [saved] = await db.items(page)
    assert.equal(saved.name, 'Loaded Shirt')
    assert.match(saved.imageUrl, /^data:image\/png/, 'saved cutout photo')
    await assertSplit(page, 1)
    await app.reload()
    const [afterReload] = await db.items(page)
    assert.equal(afterReload.imageUrl, saved.imageUrl, 'photo persists after reload')
    await app.tab('Closet')
    await visiblePhoto(page, saved.imageUrl)
  },

  async 'deleting all data deletes the photos'({open}) {
    const app = await (await open()).seed({clothing: old})
    await app.tab('Settings')
    await app.text('Delete All Local Data').click()
    await app.answer('Delete All')
    await app.page.locator('#start').waitFor()
    assert.deepEqual(await db.photos(app.page), {})
  },

}), run('photos', {
  // Older versions show no picture for "photo:" references, but must not lose any.
  ...Object.fromEntries((process.env.OLDER_DISTS || '').split(';').filter(Boolean).map((dist, i) => [
    `going back to older build ${i + 1} and forward again keeps every photo`,
    async ({open, server, context, allowOutside}) => {
      allowOutside()
      await context.route(/pngimg|unsplash/, route => route.abort())
      const now = process.env.DIST_DIR || 'dist'
      const swap = async dir => {
        await app.page.evaluate(async () => {
          for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister()
          for (const c of await caches.keys()) await caches.delete(c)
        })
        server.use(dir, dir === now)
        await app.page.goto(server.origin + '/?' + Math.random())
        await app.page.getByRole('tab', {name: 'Home'}).waitFor()
        await app.page.waitForTimeout(500)
      }
      const app = await (await open()).seed({clothing: old})
      await swap(dist)
      await wear(app)
      assert.equal((await list(app.page))[0].status, 'worn')
      await swap(now)
      await assertSplit(app.page, 2)
      assert.deepEqual((await db.items(app.page)).map(i => i.imageUrl), [photo, photoB, null])
      assert.equal((await db.items(app.page))[0].status, 'worn')
    }])),
}, {parallel: 1})])
