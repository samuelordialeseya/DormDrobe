// User data must survive storage trouble, several tabs, damaged records and backups.
import assert from 'node:assert/strict'
import {backupOf, db, item, outfit, photo, run} from './helpers.mjs'

const blockDatabase = page => page.addInitScript(() => {
  IDBFactory.prototype.open = () => { throw new DOMException('blocked', 'SecurityError') }
})
const failSaves = page => page.evaluate(() => {
  const original = IDBDatabase.prototype.transaction
  window.allowSaves = () => { IDBDatabase.prototype.transaction = original }
  IDBDatabase.prototype.transaction = function (...args) {
    const tx = original.apply(this, args)
    if (args[1] === 'readwrite') queueMicrotask(() => tx.abort())
    return tx
  }
})
const wear = async (app, index = 0) => {
  await app.tab('Closet')
  // Animations pause in a background tab, so don't wait for the button to settle.
  await app.page.getByText('Wear', {exact: true}).nth(index).click({force: true})
  await app.page.waitForTimeout(400)
}
const statuses = async page => Object.fromEntries((await db.items(page)).map(i => [i.name, i.status]))

await run('data', {
  async 'a backup with copies of sample clothes restores'({open}) {
    const app = await (await open()).start()
    const {items} = JSON.parse(await app.exported())
    const copies = [
      {...items[0], id: 'copy-now'},
      item('copy-old', 'Old copy', {imageUrl: 'https://pngimg.com/uploads/tshirt/tshirt_PNG5435.png'}),
    ]
    assert.match(await app.restore(backupOf([...items, ...copies])), /^Restored 53 garments/)
    const saved = await db.items(app.page)
    assert.equal(saved.find(i => i.id === 'copy-now').imageUrl, items[0].imageUrl)
    assert.match(saved.find(i => i.id === 'copy-old').imageUrl, /^\/samples\//)
  },

  async 'untouched samples get their photos, changed ones stay as they were'({open}) {
    const drawing = id => '/samples/' + id + '.png'
    const olive = {category: 'tops', color: 'Olive', brand: 'Shein', notes: 'Comfy sleep shirt', imageUrl: drawing('2d')}
    const black = {category: 'tops', color: 'Black', brand: 'Carhartt WIP', notes: 'Heavyweight cotton, good for layering', imageUrl: drawing('2a')}
    const old = [
      item('2d', 'Olive Green Oversized Tee', {...olive, status: 'worn', wearCount: 2}),
      item('2a', 'My black tee', black),
      item('1a', 'White Uniqlo Tee #1', {color: 'White', brand: 'Uniqlo', notes: 'Has my name in it', imageUrl: drawing('1a')}),
      item('2c', 'Gray Graphic Tee', {color: 'Gray', brand: 'From my cousin', notes: 'Packed for the weekend', imageUrl: drawing('2c')}),
      item('top_seed_1', 'Oxford Blue Button-Down', {color: 'Blue', brand: 'Ralph Lauren', notes: 'Crisp cotton for campus presentations',
        imageUrl: 'https://pngimg.com/uploads/dress_shirt/dress_shirt_PNG8114.png'}),
      item('2b', 'Renamed polo', {color: 'White', imageUrl: 'https://pngimg.com/uploads/polo_shirt/polo_shirt_PNG8166.png'}),
      item('mine', 'Olive Green Oversized Tee', {color: 'Olive', imageUrl: photo}),
    ]
    const check = async (page, step) => {
      const now = Object.fromEntries((await db.items(page)).map(i => [i.id, i]))
      const look = id => [now[id].name, now[id].color, now[id].brand, now[id].notes, now[id].imageUrl]
      assert.deepEqual(look('2d'), ['Light Blue Button-Down', 'Blue', null, 'Crisp cotton for campus days', '/samples/2d.webp'], step)
      assert.deepEqual([now['2d'].status, now['2d'].wearCount], ['worn', 2], step)
      assert.deepEqual(look('2a'), ['My black tee', 'Black', 'Carhartt WIP', black.notes, drawing('2a')], step)
      assert.deepEqual(look('1a'), ['White Uniqlo Tee #1', 'White', 'Uniqlo', 'Has my name in it', '/samples/1a.webp'], step)
      assert.deepEqual(look('2c'), ['Gray Graphic Tee', 'Gray', 'From my cousin', 'Packed for the weekend', drawing('2c')], step)
      assert.deepEqual(look('top_seed_1').slice(0, 2), ['Black Plaid Flannel Shirt', 'Black'], step)
      assert.equal(now.top_seed_1.imageUrl, '/samples/top_seed_1.webp', step)
      assert.deepEqual([now['2b'].name, now['2b'].imageUrl], ['Renamed polo', drawing('2b')], step)
      assert.deepEqual([now.mine.name, now.mine.imageUrl], ['Olive Green Oversized Tee', photo], step)
    }
    const app = await (await open()).seed({clothing: old})
    await check(app.page, 'after an update')
    assert.match(await app.restore(backupOf(old)), /^Restored 7 garments\b/)
    await check(app.page, 'after restoring an older backup')
    const restored = await app.restore(backupOf([
      item('4a_und', 'Black Boxer Briefs #1', {category: 'underwear', imageUrl: 'https://images.unsplash.com/photo-old'}),
      item('5a', 'From the phone app', {category: 'footwear', imageUrl: 'https://images.unsplash.com/photo-1550399865-ec7d23b18e8e?fm=jpg&q=80&w=600'}),
    ]))
    assert.doesNotMatch(restored, /photo/)
    assert.deepEqual((await db.items(app.page)).map(i => i.imageUrl), [null, '/samples/5a.webp'])
  },

  async 'every sample picture is in the app'({open}) {
    const app = await (await open()).start()
    const {items} = JSON.parse(await app.exported())
    const urls = items.map(i => i.imageUrl).filter(Boolean)
    assert.equal(urls.length, 41)
    const sizes = await app.page.evaluate(list => Promise.all(list.map(async src => {
      const image = Object.assign(new Image(), {src})
      await image.decode()
      return image.naturalWidth
    })), [...urls, ...urls.map(u => u.replace('.webp', '.png'))])
    assert.ok(sizes.every(Boolean))
    // Underwear and socks never show a photo.
    assert.ok(items.filter(i => i.category === 'underwear').every(i => i.imageUrl === null))
  },

  async 'web and phone-only photos are left out, and the user is told'({open}) {
    const app = await (await open()).start()
    const message = await app.restore(backupOf([
      item('a', 'Web', {imageUrl: 'https://example.org/x.png'}),
      item('b', 'Phone', {imageUrl: 'file:///data/x.jpg'}),
      item('c', 'Mine', {imageUrl: photo}),
    ]))
    assert.match(message, /Restored 3 garments.*2 photos were/)
    assert.deepEqual((await db.items(app.page)).map(i => i.imageUrl), [null, null, photo])
  },

  async 'export then restore returns the same wardrobe'({open}) {
    const items = [item('a', 'Mine ñ 👕', {imageUrl: photo, notes: '"quoted"\nline', status: 'worn', wearCount: 3})]
    const outfits = [outfit('Look', {topId: 'a'})]
    const logs = [{id: 'l', itemIds: ['a'], wornAt: '2026-02-01T00:00:00.000Z', location: 'calamba_home'}]
    const app = await (await open()).seed({clothing: items, saved_outfits: outfits, wear_history: logs})
    const file = await app.exported()
    await app.restore(backupOf([]))
    assert.deepEqual(await db.items(app.page), [])
    await app.restore(file)
    assert.deepEqual(await db.items(app.page), items)
    assert.equal(JSON.parse(await db.get(app.page, 'saved_outfits'))[0].topId, 'a')
    assert.deepEqual(JSON.parse(await db.get(app.page, 'wear_history')), logs)
  },

  async 'damaged backups change nothing'({open}) {
    const app = await (await open()).seed({clothing: [item('a', 'Keep me')]})
    const good = item('b', 'New')
    for (const bad of [
      'not json', '{"items":', {items: []}, backupOf([good], {version: '9.0.0'}), backupOf([good], {app: 'Other'}),
      backupOf([{...good, category: 'spaceship'}]), backupOf([{...good, name: ''}]), backupOf([null]),
      backupOf([{...good, createdAt: 'soon'}]), backupOf([good], {savedOutfits: [{id: 'x'}]}),
      backupOf([good], {wearHistory: [{id: 'x', itemIds: 'b'}]}), backupOf([good], {currentLocation: 'moon'}),
      backupOf([good], {locationNames: {batangas_dorm: ''}}),
    ]) {
      assert.match(await app.restore(bad), /^Restore failed/, JSON.stringify(bad))
      await app.page.getByText(/^Restore failed/).last().click()
      await app.page.getByText(/^Restore failed/).waitFor({state: 'detached'})
    }
    assert.deepEqual((await db.items(app.page)).map(i => i.name), ['Keep me'])
  },

  async 'old backups with drying, repeated ids and deleted clothes restore'({open}) {
    const app = await (await open()).start()
    const {wearCount, ...old} = item('a', 'Old', {status: 'drying'})
    assert.match(await app.restore({items: [old, item('a', 'Same id')], savedOutfits: [outfit('o', {topId: 'gone', bottomId: 'a'})]}), /^Restored 2/)
    const saved = await db.items(app.page)
    assert.deepEqual(saved.map(i => [i.name, i.status]), [['Old', 'in_laundry'], ['Same id', 'clean']])
    assert.notEqual(saved[0].id, saved[1].id)
    const [look] = JSON.parse(await db.get(app.page, 'saved_outfits'))
    assert.deepEqual([look.topId, look.bottomId], ['', 'a'])
  },

  async 'unavailable storage never shows samples in place of a real wardrobe'({open, context}) {
    const app = await (await open()).seed({clothing: [item('mine', 'My real shirt')]})
    const page = await context.newPage()
    await blockDatabase(page)
    await page.goto(new URL('/', app.page.url()).href)
    await page.getByText(/could not be opened/).waitFor()
    assert.equal(await page.evaluate(() => localStorage.getItem('@dormdrobe/fallback')), null)
    assert.deepEqual((await db.items(app.page)).map(i => i.name), ['My real shirt'])
  },

  async 'changes made in limited storage are recovered later'({open, context}) {
    const limited = await open()
    await blockDatabase(limited.page)
    await limited.start()
    await limited.restore(backupOf([item('new', 'Added while limited')]))
    await limited.page.close()
    const app = await (await open()).start()
    assert.deepEqual((await db.items(app.page)).map(i => i.name), ['Added while limited'])
    // And when the main storage turns out to hold a wardrobe already, both are kept.
    await db.put(app.page, {clothing: [item('mine', 'Mine')]})
    await app.page.evaluate(i => localStorage.setItem('@dormdrobe/fallback', JSON.stringify({'@dormdrobe/clothing': JSON.stringify(i)})),
      [item('late', 'Late add'), item('1a', 'Sample')])
    await app.reload()
    assert.deepEqual((await db.items(app.page)).map(i => i.name), ['Late add', 'Mine'])
    assert.equal(await app.page.evaluate(() => localStorage.getItem('@dormdrobe/fallback')), null)
  },

  async 'unreadable outfits and history are kept and exported'({open}) {
    const app = await (await open()).seed({saved_outfits: '[{"id":"keep-me"', wear_history: '{"a":1}'})
    await app.page.getByText(/couldn't be read/).waitFor()
    assert.equal(await db.get(app.page, 'saved_outfits'), '[]')
    const {unreadableRecords} = JSON.parse(await app.exported())
    assert.equal(unreadableRecords['@dormdrobe/saved_outfits.unreadable'], '[{"id":"keep-me"')
    assert.equal(unreadableRecords['@dormdrobe/wear_history.unreadable'], '{"a":1}')
  },

  async 'unreadable clothes open an empty closet, not samples'({open}) {
    const app = await (await open()).seed({clothing: '[{"id":"x","na'})
    assert.equal(await db.get(app.page, 'clothing'), '[]')
    assert.equal(await db.get(app.page, 'clothing.unreadable'), '[{"id":"x","na')
    assert.match(await app.restore(backupOf([item('a', 'Back')])), /^Restored 1/)
  },

  async 'incomplete rows are repaired so search works'({open}) {
    const app = await (await open()).seed({clothing: [{id: 'x', name: 'Bare row', status: 'worn'}]})
    await app.tab('Closet')
    await app.page.getByLabel('Search closet').click()
    await app.page.getByPlaceholder(/^Search by name/).fill('bare')
    await app.page.getByText('Bare row').first().waitFor()
    assert.equal((await db.items(app.page))[0].wearCount, 1)
  },

  async "a sample's photo is never put on the user's own clothes"({open}) {
    const app = await (await open()).seed({clothing: [item('mine', 'White Uniqlo Tee #1')]})
    assert.equal((await db.items(app.page))[0].imageUrl, null)
  },

  async 'two tabs keep both changes'({open}) {
    const a = await (await open()).seed({clothing: [item('1', 'Shirt One'), item('2', 'Shirt Two')]})
    const b = await (await open()).start()
    await wear(a, 0)
    await b.page.waitForTimeout(400)
    await wear(b, 0)
    assert.deepEqual(await statuses(a.page), {'Shirt One': 'worn', 'Shirt Two': 'worn'})
  },

  async 'a tab that missed an update does not overwrite it'({open}) {
    const a = await open()
    // A sleeping tab: it never hears from the others.
    await a.page.addInitScript(() => { delete window.BroadcastChannel })
    await a.seed({clothing: [item('1', 'Shirt One'), item('2', 'Shirt Two')]})
    const b = await (await open()).start()
    await wear(b, 0)
    await wear(a, 1)
    await a.page.getByText(/changed in another tab/).waitFor()
    assert.deepEqual(await statuses(a.page), {'Shirt One': 'worn', 'Shirt Two': 'clean'})
    await wear(a, 0)
    assert.deepEqual(await statuses(a.page), {'Shirt One': 'worn', 'Shirt Two': 'worn'})
  },

  async 'a failed save says so and is retried with the next change'({open}) {
    const app = await (await open()).seed({clothing: [item('1', 'Shirt One'), item('2', 'Shirt Two')]})
    await failSaves(app.page)
    await wear(app, 0)
    await app.page.getByText(/isn't saved yet/).waitFor()
    assert.equal(await app.page.getByText(/^Wearing .* today$/).count(), 0)
    assert.equal(await app.page.locator('#notice').isVisible(), true)
    await app.page.evaluate(() => window.allowSaves())
    await wear(app, 0)
    assert.deepEqual(await statuses(app.page), {'Shirt One': 'worn', 'Shirt Two': 'worn'})
    assert.equal(JSON.parse(await db.get(app.page, 'wear_history')).length, 2)
    assert.equal(await app.page.locator('#notice').isVisible(), false)
  },

  async 'a dropped database connection reconnects'({open}) {
    const app = await open()
    await app.page.addInitScript(() => {
      const original = IDBFactory.prototype.open
      window.connections = []
      IDBFactory.prototype.open = function (...args) {
        const request = original.apply(this, args)
        request.addEventListener('success', () => window.connections.push(request.result))
        return request
      }
    })
    await app.seed({clothing: [item('1', 'Shirt One')]})
    await app.page.evaluate(() => window.connections.forEach(c => c.close()))
    await wear(app)
    assert.deepEqual(await statuses(app.page), {'Shirt One': 'worn'})
  },

  async 'undoing a delete puts the piece back in its outfits, once'({open}) {
    const app = await (await open()).seed({
      clothing: [item('1', 'First'), item('2', 'Second')], saved_outfits: [outfit('Look', {topId: '2'})],
    })
    await app.tab('Closet')
    await app.page.getByText('Second', {exact: true}).first().click()
    await app.page.getByText(/^(Delete|Remove)/).last().click()
    await app.page.getByText('Removed Second').waitFor()
    assert.equal((await db.items(app.page)).length, 1)
    await app.text('Undo').dblclick()
    await app.page.waitForTimeout(500)
    assert.deepEqual((await db.items(app.page)).map(i => i.name), ['First', 'Second'])
    assert.equal(JSON.parse(await db.get(app.page, 'saved_outfits'))[0].topId, '2')
  },

  async 'exporting from an outdated tab does not make it overwrite newer data'({open}) {
    const a = await open()
    await a.page.addInitScript(() => { delete window.BroadcastChannel })
    await a.seed({clothing: [item('1', 'Shirt One'), item('2', 'Shirt Two')]})
    const b = await (await open()).start()
    await wear(b, 0)
    await a.exported()
    await wear(a, 1)
    await a.page.getByText(/changed in another tab/).waitFor()
    assert.deepEqual(await statuses(a.page), {'Shirt One': 'worn', 'Shirt Two': 'clean'})
  },

  async 'a big wardrobe opens in part and scrolls to the end'({open}) {
    const app = await (await open()).seed({clothing: Array.from({length: 120}, (_, i) => item(`i${i}`, `Piece ${i}`))})
    await app.tab('Closet')
    assert.ok(await app.page.getByText(/^Piece/).count() < 60)
    for (let i = 0; i < 30 && !await app.page.getByText('Piece 119').count(); i++) {
      await app.page.getByText(/^Piece/).last().scrollIntoViewIfNeeded()
      await app.page.waitForTimeout(120)
    }
    await app.page.getByText('Piece 119').scrollIntoViewIfNeeded()
  },

  async 'camera photos are shrunk and unreadable ones are refused'({open}) {
    const app = await (await open()).seed({clothing: []})
    await app.tab('Closet')
    await app.page.getByLabel(/^Add/).last().click()
    const pick = async (name, buffer) => {
      const [chooser] = await Promise.all([app.page.waitForEvent('filechooser'), app.text('Choose Gallery').click()])
      await chooser.setFiles({name, mimeType: 'image/jpeg', buffer})
    }
    await pick('broken.jpg', Buffer.from('not a picture'))
    await app.page.getByText(/can't open that photo/).waitFor()
    // Noise is the worst case for compression, like a busy real photo.
    const big = await app.page.evaluate(() => {
      const canvas = Object.assign(document.createElement('canvas'), {width: 4000, height: 3000})
      const ctx = canvas.getContext('2d')
      for (let i = 0; i < 60000; i++) {
        ctx.fillStyle = `hsl(${Math.random() * 360} 60% 50%)`
        ctx.fillRect(Math.random() * 4000, Math.random() * 3000, 24, 24)
      }
      return canvas.toDataURL('image/jpeg', 0.95).split(',')[1]
    })
    await pick('big.jpg', Buffer.from(big, 'base64'))
    await app.text('Remove Background').waitFor()
    await app.page.getByPlaceholder(/Airism/).fill('Photographed')
    await app.text('Save to Wardrobe').click()
    await app.page.waitForTimeout(500)
    const [saved] = await db.items(app.page)
    const size = await app.page.evaluate(async src => {
      const img = new Image(); img.src = src; await img.decode(); return [img.naturalWidth, img.naturalHeight]
    }, saved.imageUrl)
    assert.deepEqual(size, [1200, 900])
    assert.ok(saved.imageUrl.length < big.length / 4, `${big.length} -> ${saved.imageUrl.length}`)
    console.log(`     photo size ${Math.round(big.length / 1024)} KB -> ${Math.round(saved.imageUrl.length / 1024)} KB`)
  },

  async 'a new garment starts at the current place'({open}) {
    const app = await (await open()).seed({clothing: [item('1', 'Shirt')]})
    const {page} = app
    const go = async place => { await app.tab('Closet'); await page.getByRole('radio', {name: place}).filter({visible: true}).click(); await page.waitForTimeout(300) }
    const add = async () => { await page.getByLabel('Add clothing').click(); await page.waitForTimeout(350) }
    const save = async name => { await page.getByPlaceholder(/Airism/).fill(name); await app.text('Save to Wardrobe').click(); await page.waitForTimeout(500) }
    await app.tab('Closet')
    await add(); await page.getByRole('button', {name: 'Close', exact: true}).last().click()
    await go('Calamba Home'); await add(); await save('At home')
    await go('Batangas Dorm'); await add(); await save('Back at the dorm')
    // A place the user picks wins.
    await add(); await page.getByRole('button', {name: 'Transit Bag'}).filter({visible: true}).last().click(); await save('Picked')
    const places = Object.fromEntries((await db.items(page)).map(i => [i.name, i.location]))
    assert.deepEqual(places, {Shirt: 'batangas_dorm', 'At home': 'calamba_home', 'Back at the dorm': 'batangas_dorm', Picked: 'in_transit_bag'})
  },

  async 'a renamed bag goes by its new name everywhere'({open}) {
    const app = await (await open()).seed({
      clothing: [item('1', 'Shirt')],
      location_names: {batangas_dorm: 'Batangas Dorm', calamba_home: 'Calamba Home', in_transit_bag: 'Weekend Duffel'},
    })
    const {page} = app
    const seen = text => page.getByText(text).filter({visible: true})
    const noOldName = async where => assert.equal(await seen(/transit bag/i).count(), 0, where)
    await noOldName('Home')
    await seen('Pack Bag').click()
    await page.getByRole('dialog', {name: 'Pack Bag'}).getByText(/^Select all/).click()
    await seen('Put 1 item in Weekend Duffel').waitFor()
    await noOldName('Pack Bag')
    await seen('Put 1 item in Weekend Duffel').click()
    await seen('Packed 1 item in Weekend Duffel').waitFor()
    await noOldName('the message')
    await page.waitForTimeout(600)
    await page.getByLabel('Add clothing').click()
    await page.getByRole('dialog', {name: 'Add Item'}).getByRole('button', {name: 'Weekend Duffel'}).waitFor()
    await noOldName('Add Item')
  },

  async 'Closet laundry actions respect filters, location, wear counts and Undo'({open}) {
    const seeded = [
      item('d1', 'Dorm Worn Tee', {category: 'tops', status: 'worn', wearCount: 2}),
      item('d2', 'Dorm Worn Jeans', {category: 'bottoms', status: 'worn', wearCount: 3}),
      item('d3', 'Dorm Laundry Polo', {category: 'tops', status: 'in_laundry', wearCount: 1}),
      item('d4', 'Dorm Clean Shirt', {category: 'tops', status: 'clean', wearCount: 0}),
      item('h1', 'Home Worn Tee', {category: 'tops', location: 'calamba_home', status: 'worn', wearCount: 4}),
      item('h2', 'Home Laundry Pants', {category: 'bottoms', location: 'calamba_home', status: 'in_laundry', wearCount: 2}),
      item('b1', 'Bag Worn Hoodie', {category: 'tops', location: 'in_transit_bag', status: 'worn', wearCount: 2}),
    ]
    const app = await (await open()).seed({clothing: seeded}), {page} = app
    const snap = async () => Object.fromEntries((await db.items(page)).map(i => [i.id, [i.status, i.wearCount]]))
    const initial = await snap()
    const undo = async () => { await page.getByRole('status').getByText('Undo', {exact: true}).click(); await page.waitForTimeout(400) }

    await app.tab('Closet')
    await page.getByRole('tab', {name: /^Laundry/}).click(); await page.waitForTimeout(300)

    // Filter to Tops: only visible tops at Batangas Dorm should change
    await page.getByRole('button', {name: 'Filter', exact: true}).click(); await page.waitForTimeout(300)
    await page.getByRole('dialog').getByText('Tops', {exact: true}).click()
    await page.getByRole('dialog').getByText('Show 2 pieces', {exact: true}).click(); await page.waitForTimeout(300)

    await app.text('Worn → Laundry (1)').click(); await page.waitForTimeout(400)
    assert.deepEqual(await snap(), {...initial, d1: ['in_laundry', 2]}, 'filtered Worn -> Laundry keeps wear count and leaves others alone')
    await undo()
    assert.deepEqual(await snap(), initial, 'Undo restores filtered Worn -> Laundry')

    await app.text('Wash all → Clean (2)').click(); await page.waitForTimeout(400)
    assert.deepEqual(await snap(), {...initial, d1: ['clean', 0], d3: ['clean', 0]}, 'filtered Wash all resets wear counts for listed tops only')
    await undo()
    assert.deepEqual(await snap(), initial, 'Undo restores each washed piece to its own status and wear count')

    // Clear filter: all dirty items at Batangas Dorm change, never Home or Transit Bag
    await page.getByLabel('Remove filter Tops').click(); await page.waitForTimeout(300)
    await app.text('Worn → Laundry (2)').click(); await page.waitForTimeout(400)
    assert.deepEqual(await snap(), {...initial, d1: ['in_laundry', 2], d2: ['in_laundry', 3]}, 'unfiltered Worn -> Laundry respects location boundaries')
    await undo()
    assert.deepEqual(await snap(), initial, 'Undo restores unfiltered Worn -> Laundry')

    await app.text('Wash all → Clean (3)').click(); await page.waitForTimeout(400)
    assert.deepEqual(await snap(), {...initial, d1: ['clean', 0], d2: ['clean', 0], d3: ['clean', 0]}, 'unfiltered Wash all respects location boundaries')
    await undo()
    assert.deepEqual(await snap(), initial, 'Undo restores all washed items with exact wear counts')
  },

  async 'deleting all data removes every DormDrobe record and nothing else'({open}) {
    const app = await (await open()).seed({clothing: [item('1', 'Private')], 'clothing.unreadable': 'x'})
    await app.page.evaluate(() => localStorage.setItem('someone-else', 'keep'))
    await app.tab('Settings')
    await app.text('Delete All Local Data').click()
    await app.answer('Delete All')
    await app.page.locator('#start').waitFor()
    assert.deepEqual(await app.page.evaluate(() => Object.keys(localStorage)), ['someone-else'])
    assert.equal(await db.get(app.page, 'clothing'), '[]')
    assert.equal(await db.get(app.page, 'clothing.unreadable'), undefined)
  },
})
