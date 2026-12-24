// Sheets, tabs, messages and the keyboard behave like a phone app's.
import assert from 'node:assert/strict'
import {db, drive, item, run} from './helpers.mjs'

const settle = (app, ms = 450) => app.page.waitForTimeout(ms)
/** Pulls something down with one steady movement. */
async function drag(app, target, by = 220) {
  const box = await target.boundingBox()
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await app.page.mouse.move(x, y)
  await app.page.mouse.down()
  for (let i = 1; i <= 8; i++) { await app.page.mouse.move(x, y + by * i / 8); await app.page.waitForTimeout(16) }
  await app.page.mouse.up()
  await settle(app)
}
const sheet = app => app.page.getByRole('dialog')
const title = (app, text) => sheet(app).getByText(text, {exact: true}).first()
const open = {
  garment: async app => { await app.page.getByText('White Uniqlo Tee #1').first().click(); await settle(app) },
  add: async app => { await app.page.getByLabel('Add clothing').click(); await settle(app) },
  pack: async app => { await app.page.getByLabel('Pack bag').click(); await settle(app) },
}
const tabBar = app => app.page.getByRole('tablist').filter({has: app.page.getByRole('tab', {name: 'Home'})})
const selected = app => app.page.getByRole('tab', {selected: true}).filter({hasText: /^(Home|Closet|Outfits|Settings)$/}).innerText()
/** Scroll distance of the list in the middle of the screen. */
const scrolled = (app, to) => app.page.evaluate(to => {
  let area = document.elementFromPoint(195, 500)
  while (!(/auto|scroll/.test(getComputedStyle(area).overflowY) && area.scrollHeight > area.clientHeight + 50)) area = area.parentElement
  if (to !== undefined) area.scrollTop = to
  return area.scrollTop
}, to)

await run('sheets', {
  async 'every sheet closes when its title is pulled down'({open: start}) {
    const app = await (await start()).start()
    await app.tab('Closet')
    for (const [show, text] of [['garment', 'White Uniqlo Tee #1'], ['add', 'Add Item'], ['pack', 'Pack Bag']]) {
      await open[show](app)
      await drag(app, title(app, text), 30)
      assert.equal(await sheet(app).count(), 1, `${text} should stay after a small pull`)
      await drag(app, title(app, text))
      assert.equal(await sheet(app).count(), 0, `${text} should close`)
    }
    const items = await db.items(app.page)
    items.find(i => i.location === 'in_transit_bag').status = 'worn'
    await db.put(app.page, {clothing: items}); await app.reload(); await app.tab('Home')
    await app.page.getByText('Unpack here').click(); await settle(app)
    await drag(app, sheet(app).getByText(/^Unpack \d+ item/))
    assert.equal(await sheet(app).count(), 0, 'Unpack should close')
  },

  async 'the last button can be reached with the phone sideways'({open: start}) {
    const app = await (await start()).start()
    const {page} = app
    await page.setViewportSize({width: 844, height: 390})
    const reach = async (label, name) => {
      await settle(app)
      await page.mouse.move(422, 330); await page.mouse.wheel(0, 2000); await settle(app, 250)
      const box = await sheet(app).getByText(label, {exact: true}).last().boundingBox()
      assert.ok(box.y > 0 && box.y + box.height <= 390, `${name}: ${label} ends at ${Math.round(box.y + box.height)}`)
      await page.keyboard.press('Escape'); await settle(app)
    }
    await app.tab('Closet')
    await open.garment(app); await reach('Delete', 'garment')
    await open.add(app); await reach('Save to Wardrobe', 'Add Item')
    await page.getByRole('tab', {name: /^Laundry/}).click()
    await page.getByText('Wear again', {exact: true}).first().click(); await reach('Cancel', 'Wear Again')
    await app.tab('Outfits'); await app.text('Fit Gen').click(); await settle(app)
    await app.text('Save').click(); await reach('Save Outfit', 'Save to Lookbook')
  },

  async 'pulling down unfinished work asks and puts the sheet back'({open: start}) {
    const app = await (await start()).start()
    await app.tab('Closet'); await open.add(app)
    const before = await title(app, 'Add Item').boundingBox()
    await app.page.getByPlaceholder(/Airism/).fill('Draft')
    await drag(app, title(app, 'Add Item'))
    await app.answer('Keep Editing'); await settle(app)
    assert.equal(await app.page.getByPlaceholder(/Airism/).inputValue(), 'Draft')
    assert.ok(Math.abs((await title(app, 'Add Item').boundingBox()).y - before.y) < 2)
  },

  async 'the tab bar is out of reach under Add Item and Pack Bag'({open: start}) {
    const app = await (await start()).start()
    await app.tab('Closet')
    const spot = await app.page.getByRole('tab', {name: 'Home'}).boundingBox()
    for (const show of ['add', 'pack']) {
      await open[show](app)
      assert.equal(await app.page.getByRole('tab', {name: 'Home'}).count(), 0, 'hidden from screen readers')
      assert.ok(await app.page.evaluate(([x, y]) => !!document.elementFromPoint(x, y).closest('[role=dialog]'), [spot.x + 20, spot.y + 20]))
      await app.page.keyboard.press('Escape'); await settle(app)
      assert.equal(await selected(app), 'Closet')
    }
  },

  async 'packing from Home ends in the bag, and saves once'({open: start}) {
    const app = await (await start()).seed({clothing: [item('1', 'Shirt'), item('2', 'Tee')]})
    await app.page.getByText(/^Pack/).filter({visible: true}).last().click(); await settle(app)
    await app.page.getByText(/^Select all/).click()
    await app.page.getByText(/^Put 2 items/).dblclick(); await settle(app, 600)
    assert.equal(await selected(app), 'Closet')
    await app.page.getByRole('tab', {name: /Bag/, selected: true}).waitFor()
    assert.deepEqual((await db.items(app.page)).map(i => i.location), ['in_transit_bag', 'in_transit_bag'])
  },

  async 'saving twice quickly adds one garment'({open: start}) {
    const app = await (await start()).seed({clothing: [item('1', 'Shirt')]})
    await app.tab('Closet'); await open.add(app)
    await app.page.getByPlaceholder(/Airism/).fill('Once')
    await app.text('Save to Wardrobe').dblclick(); await settle(app, 600)
    assert.equal((await db.items(app.page)).filter(i => i.name === 'Once').length, 1)
  },

  async 'tapping the current tab scrolls to the top'({open: start}) {
    const app = await (await start()).start()
    for (const tab of ['Closet', 'Home', 'Settings']) {
      await app.tab(tab)
      assert.ok(await scrolled(app, 300) > 40, `${tab} should scroll`)
      await app.tab(tab); await settle(app, 500)
      assert.equal(await scrolled(app), 0, tab)
    }
  },

  async 'a reload or a help page returns to the same tab'({open: start, server, context}) {
    const app = await (await start()).start()
    await app.tab('Outfits'); await app.reload(); assert.equal(await selected(app), 'Outfits')
    await app.tab('Settings')
    await app.page.goto(server.origin + '/about'); await app.page.goto(server.origin)
    await app.page.getByRole('tab', {name: 'Home'}).waitFor()
    assert.equal(await selected(app), 'Settings')
    // A fresh launch still opens on Home.
    const fresh = drive(await context.newPage(), server.origin)
    await fresh.start(); assert.equal(await selected(fresh), 'Home')
  },

  async 'messages sit above the tab bar and the Fit Gen buttons'({open: start}) {
    const app = await (await start()).start()
    const message = async () => (await app.page.getByRole('status').locator('> *').first().boundingBox())
    await app.tab('Closet')
    await app.page.getByText('Wear', {exact: true}).first().click(); await settle(app, 600)
    let box = await message()
    assert.ok(box.y > 422, 'in the lower half')
    assert.ok(box.y + box.height <= (await tabBar(app).boundingBox()).y, 'above the tab bar')
    await drag(app, app.page.getByRole('status').locator('> *').first(), 60)
    assert.equal(await app.page.getByRole('status').count(), 0, 'pulled away')
    await app.tab('Outfits'); await app.text('Fit Gen').click(); await settle(app)
    await app.text('Save').click(); await settle(app); await app.text('Save Outfit').click(); await settle(app, 600)
    box = await message()
    const dock = await app.text('Wear Today').boundingBox()
    assert.ok(box.y + box.height <= dock.y, 'above the Fit Gen buttons')
  },

  async 'the tab bar makes room for the keyboard'({context, server}) {
    const phone = await context.browser().newContext({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true})
    try {
      const app = await drive(await phone.newPage(), server.origin).start()
      const {page} = app
      await app.tab('Closet'); await page.getByLabel('Search closet').click()
      const field = page.getByPlaceholder(/^Search by/)
      await field.focus()
      assert.ok(await tabBar(app).isVisible(), 'a focused field alone is not a keyboard')
      await page.setViewportSize({width: 390, height: 500}); await settle(app)
      assert.equal(await tabBar(app).count(), 0)
      await page.setViewportSize({width: 390, height: 844}); await settle(app)
      assert.ok(await tabBar(app).isVisible())
    } finally { await phone.close() }
  },

  async 'the Next key moves through the fields'({open: start}) {
    const app = await (await start()).start()
    const {page} = app
    const focused = () => page.evaluate(() => document.activeElement.getAttribute('aria-label'))
    await app.tab('Closet'); await open.add(app)
    await page.getByLabel('Item name', {exact: true}).focus()
    for (const next of ['Color', 'Brand', 'Notes']) { await page.keyboard.press('Enter'); assert.equal(await focused(), next) }
  },

  async 'a place is renamed in its own sheet'({open: start}) {
    const app = await (await start()).start()
    const {page} = app
    const row = name => page.getByRole('button', {name}).filter({visible: true})
    const field = page.getByLabel('Dorm name', {exact: true})
    await app.tab('Settings')
    await row(/^Dorm/).click(); await settle(app)
    assert.equal(await field.inputValue(), 'Batangas Dorm')
    assert.ok(await field.evaluate(e => e === document.activeElement), 'ready to type')
    await field.fill('Taft Condo'); await page.keyboard.press('Enter'); await settle(app)
    assert.equal(await sheet(app).count(), 0)
    await row(/^Dorm.*Taft Condo/).waitFor()
    assert.ok(await row(/^Dorm/).evaluate(e => e === document.activeElement), 'focus is back on the row')
    assert.deepEqual(JSON.parse(await db.get(page, 'location_names')), {batangas_dorm: 'Taft Condo', calamba_home: 'Calamba Home', in_transit_bag: 'Transit Bag'})
    // Clearing the name brings the original back.
    await row(/^Dorm/).click(); await settle(app); await field.fill('  '); await app.text('Save').click(); await settle(app)
    await row(/^Dorm.*Batangas Dorm/).waitFor()
  },

  async 'only the first Guided Fit step takes its time'({open: start}) {
    const app = await (await start()).start()
    await app.tab('Outfits')
    /** Milliseconds from a tap until the new step has fully appeared. */
    const reveal = (press, heading) => app.page.evaluate(([press, heading]) => new Promise(done => {
      const find = text => [...document.querySelectorAll('div')].filter(e => !e.children.length && new RegExp(text).test(e.textContent) && e.checkVisibility()).pop()
      const seen = e => { let o = 1; for (; e; e = e.parentElement) o *= getComputedStyle(e).opacity; return o }
      const from = performance.now()
      find(press).click()
      const look = () => {
        const button = find('^(Continue|Review Outfit)$'), head = find(heading)
        if (head && button && seen(head) > 0.99 && seen(button) > 0.99) done(performance.now() - from)
        else requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    }), [press, heading])
    const first = await reveal('^Guided Fit$', '^What will you wear')
    const second = await reveal('^Continue$', '^Which .* will you wear')
    assert.ok(first > 900, `first step took ${first} ms`)
    assert.ok(second < 600, `second step took ${second} ms`)
  },
})
