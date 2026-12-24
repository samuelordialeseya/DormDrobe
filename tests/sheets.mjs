// Sheets, tabs, messages and the keyboard behave like a phone app's.
import assert from 'node:assert/strict'
import {db, drive, item, outfit, run} from './helpers.mjs'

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
/** Pulls with a finger, from a spot on the screen. */
async function pull(app, {x, y}, by = 220) {
  const cdp = await app.page.context().newCDPSession(app.page)
  const touch = (type, dy) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y: y + dy}]})
  await touch('touchStart', 0)
  for (let i = 1; i <= 10; i++) { await touch('touchMove', by * i / 10); await app.page.waitForTimeout(16) }
  await app.page.waitForTimeout(120); await touch('touchEnd')
  await cdp.detach(); await settle(app)
}
const middle = async target => { const b = await target.boundingBox(); return {x: b.x + b.width / 2, y: b.y + b.height / 2} }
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

  async 'a finger can pull a sheet down from anywhere on it'({context, server}) {
    const phone = await context.browser().newContext({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true})
    try {
      const app = await drive(await phone.newPage(), server.origin).start()
      const {page} = app
      const inside = text => sheet(app).getByText(text, {exact: true}).first()
      const shows = [
        ['Settings', () => page.getByRole('button', {name: /^Bag/}).filter({visible: true}).click(), () => sheet(app).getByRole('textbox')],
        ['Settings', () => page.getByRole('button', {name: /^Bag/}).filter({visible: true}).click(), () => inside('Bag Name')],
        ['Settings', () => app.text('Pieces').click(), () => inside('Total Pieces')],
        ['Closet', () => open.garment(app), () => inside('Clean')],
        ['Closet', () => open.add(app), () => inside('Take Photo').or(sheet(app).getByRole('textbox').first()).first()],
        ['Closet', () => open.pack(app), () => sheet(app).getByRole('checkbox').first()],
        ['Closet', () => page.getByRole('button', {name: 'Filter', exact: true}).click(), () => inside('Tops')],
      ]
      for (const [i, [tab, show, spot]] of shows.entries()) {
        await app.tab(tab); await show(); await settle(app)
        await pull(app, await middle(spot()), 25)
        assert.equal(await sheet(app).count(), 1, `sheet ${i} stays after a small pull`)
        // Only as far as there is screen left below the finger
        const at = await middle(spot())
        await pull(app, at, Math.min(220, 840 - at.y))
        assert.equal(await sheet(app).count(), 0, `sheet ${i} closes`)
      }
      // A pull is not a tap: nothing was picked on the way.
      assert.equal(await page.getByLabel(/^Remove filter/).count(), 0)

      // A list that is scrolled down goes back up first.
      await open.pack(app)
      const list = {x: 195, y: 520}
      await pull(app, list, -300); await settle(app)
      const down = await scrolled(app)
      assert.ok(down > 100, 'the list scrolls')
      await pull(app, list, 90)
      assert.equal(await sheet(app).count(), 1)
      assert.ok(await scrolled(app) < down, 'the list scrolls back')
    } finally { await phone.close() }
  },

  async 'Closet filters narrow the list and can be removed'({open: start}) {
    const app = await (await start()).start()
    const {page} = app
    await app.tab('Closet')
    const filter = page.getByRole('button', {name: /^Filter/})
    await filter.click(); await settle(app)
    await sheet(app).getByText('Footwear', {exact: true}).click()
    await sheet(app).getByRole('switch', {name: 'Show all places'}).click()
    const shoes = (await db.items(page)).filter(i => i.category === 'footwear').length
    await app.text(`Show ${shoes} pieces`).click(); await settle(app)
    assert.equal(await filter.getAttribute('aria-label'), 'Filter, 2 on')
    assert.equal(await page.getByText('Black Crew Tee').filter({visible: true}).count(), 0)
    await page.getByLabel('Remove filter Footwear').click()
    await page.getByLabel('Remove filter All places').click()
    await page.getByText('Black Crew Tee').filter({visible: true}).first().waitFor()
    assert.equal(await filter.getAttribute('aria-label'), 'Filter')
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
    await app.page.setViewportSize({width: 390, height: 640}) // everything on Home fits a tall phone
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
    assert.equal(await selected(app), 'Closet', 'a pull is not a tap')
    await app.tab('Outfits'); await app.text('Fit Gen').click(); await settle(app)
    await app.text('Save').click(); await settle(app); await app.text('Save Outfit').click(); await settle(app, 600)
    box = await message()
    const dock = await app.text('Wear Today').boundingBox()
    assert.ok(box.y + box.height <= dock.y, 'above the Fit Gen buttons')
  },

  async 'tapping a message opens what it is about'({open: start}) {
    const worn = {status: 'worn', wearCount: 1}
    const app = await (await start()).seed({
      clothing: [
        item('1', 'Shirt'), item('2', 'Jeans', {category: 'bottoms'}), item('3', 'Old Tee', worn),
        item('4', 'Home Tee', {...worn, location: 'calamba_home'}), item('5', 'Cap', {category: 'accessories'}),
      ],
      saved_outfits: [outfit('Monday', {topId: '1', bottomId: '2'})], wear_history: [],
    })
    const {page} = app
    const message = page.getByRole('status')
    const seen = text => page.getByText(text).filter({visible: true}).first().waitFor()
    /** Taps the message itself, not its Undo. */
    const follow = async (says, leads) => {
      await message.getByText(says).waitFor(); await settle(app, 300)
      await message.getByRole('button', {name: leads}).click(); await settle(app, 600)
      assert.equal(await message.count(), 0, `${leads} closes the message`)
    }
    const zone = name => page.getByRole('tab', {name, selected: true}).filter({visible: true}).waitFor()
    const card = name => page.getByText(name, {exact: true}).filter({visible: true})

    // Wearing something leads to the Wear Log, from the Closet and from the Lookbook.
    await app.tab('Closet')
    await page.getByText('Wear', {exact: true}).first().click()
    await follow(/^Wearing .* today$/, /View Wear Log$/)
    assert.equal(await selected(app), 'Outfits'); await zone(/^Wear Log \(1\)/)
    await page.getByRole('tab', {name: /^Lookbook/}).click()
    await app.text('Wear This').click(); await settle(app)
    if (await sheet(app).count()) { await page.getByText(/^Yes|^Wear again/i).last().click(); await settle(app) }
    if (await message.getByText(/^Logged/).count()) {
      await follow(/^Logged "Monday"/, /View Wear Log$/)
      await zone(/^Wear Log \(2\)/)
    } else assert.fail('the outfit was not logged')

    // Moving clothes leads to their tab, past a search, a filter and the other place.
    await app.tab('Closet')
    await page.getByRole('button', {name: /^Filter/}).click(); await settle(app)
    await sheet(app).getByRole('switch', {name: 'Show all places'}).click()
    await page.keyboard.press('Escape'); await settle(app)
    await page.getByRole('tab', {name: /^Laundry/}).click()
    await page.getByLabel('Search closet').click(); await page.getByPlaceholder(/^Search by/).fill('Home Tee')
    await page.getByText('To Laundry', {exact: true}).filter({visible: true}).first().click()
    await app.tab('Settings')
    await follow('Home Tee moved to Laundry', /View laundry$/)
    assert.equal(await selected(app), 'Closet'); await zone(/^Laundry/)
    await card('Home Tee').first().waitFor(); await card('Old Tee').first().waitFor()
    assert.equal(await page.getByPlaceholder(/^Search by/).filter({visible: true}).count(), 0)
    // Coming back later shows only this place again.
    await app.tab('Home'); await app.tab('Closet')
    assert.equal(await card('Home Tee').count(), 0)

    // Adding a piece leads to its card.
    await open.add(app); await page.getByPlaceholder(/Airism/).fill('New Polo')
    await app.text('Save to Wardrobe').click(); await settle(app, 600)
    await app.tab('Home')
    await follow('Added New Polo to wardrobe', /View piece$/)
    await page.getByRole('dialog', {name: 'New Polo'}).waitFor()
    await page.keyboard.press('Escape'); await settle(app)

    // Packing leads to the bag.
    await open.pack(app); await sheet(app).getByRole('checkbox').first().click()
    await page.getByText(/^Put 1 item/).click(); await settle(app, 600)
    await app.tab('Home')
    await follow(/^Packed 1 item/, /View bag$/); await zone(/Bag/)
  },

  async 'a message never undoes and opens at once, or leads out of unfinished work'({open: start}) {
    const app = await (await start()).seed({clothing: [item('1', 'Shirt'), item('2', 'Tee')]})
    const {page} = app
    const message = page.getByRole('status')
    await app.tab('Closet')
    await page.getByText('Wear', {exact: true}).first().click(); await settle(app)
    await app.text('Undo').click(); await settle(app)
    assert.equal(await selected(app), 'Closet')
    assert.deepEqual((await db.items(page)).map(i => i.status), ['clean', 'clean'])

    // While Add Item is open, the message has nowhere to lead and a tap only closes it.
    await page.getByText('Wear', {exact: true}).first().click(); await settle(app, 200)
    await open.add(app)
    await page.getByPlaceholder(/Airism/).fill('Draft')
    assert.equal(await message.getByText('View Wear Log').count(), 0)
    await message.getByText(/^Wearing/).click(); await settle(app)
    assert.equal(await message.count(), 0)
    assert.equal(await page.getByPlaceholder(/Airism/).inputValue(), 'Draft')

    // A hint has nothing to open.
    await page.getByPlaceholder(/Airism/).fill(' '); await app.text('Save to Wardrobe').click()
    await message.getByText('Give your clothing item a name').click(); await settle(app)
    assert.equal(await message.count(), 0); assert.equal(await sheet(app).count(), 1)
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

  async 'a sheet stays still while the keyboard opens and closes'({context, server}) {
    for (const kind of ['iPhone', 'Android']) {
      const phone = await context.browser().newContext({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true})
      try {
        const page = await phone.newPage()
        // Android makes the page shorter. An iPhone covers it, and only reports a shorter view.
        if (kind === 'iPhone') await page.addInitScript(() => {
          const view = Object.assign(new EventTarget(), {width: 390, height: 844, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1})
          Object.defineProperty(window, 'visualViewport', {value: view})
          window.keyboard = height => { view.height = 844 - height; view.dispatchEvent(new Event('resize')) }
        })
        const app = drive(page, server.origin)
        await app.seed({clothing: [item('1', 'Shirt'), item('2', 'Jeans', {category: 'bottoms'})]})
        const keyboard = async height => {
          if (kind === 'iPhone') await page.evaluate(height => keyboard(height), height)
          else await page.setViewportSize({width: 390, height: 844 - height})
        }
        const cases = {
          'Outfit name': async () => { await app.tab('Outfits'); await app.text('Fit Gen').click(); await app.text('Save').click() },
          'Dorm name': async () => { await app.tab('Settings'); await page.getByRole('button', {name: /^Dorm/}).filter({visible: true}).click() },
        }
        for (const [label, show] of Object.entries(cases)) {
          await show()
          const field = page.getByLabel(label, {exact: true}), button = sheet(app).getByText(/^Save( Outfit)?$/).last()
          await field.waitFor()
          assert.ok(await field.evaluate(e => e === document.activeElement), 'ready to type')
          // Every frame from here: the slide up, with the keyboard arriving in the middle of it
          await field.evaluate(e => {
            window.tops = []
            const look = () => { if (!e.isConnected) return; tops.push(e.getBoundingClientRect().top); requestAnimationFrame(look) }
            look()
          })
          await page.waitForTimeout(80); await keyboard(336); await settle(app, 600)
          const sliding = await page.evaluate(() => tops.splice(0))
          assert.ok(sliding.every((top, i) => !i || top <= sliding[i - 1] + 0.5), `${kind}, ${label}: only moves up while opening`)
          const box = await button.boundingBox()
          assert.ok(box.y + box.height < 844 - 336, `${kind}, ${label}: the button is above the keyboard`)
          for (const height of [0, 300, 336, 0]) { await keyboard(height); await settle(app, 150) }
          const still = await page.evaluate(() => tops)
          assert.ok(Math.max(...still) - Math.min(...still) < 1, `${kind}, ${label}: moved ${Math.round(Math.max(...still) - Math.min(...still))}px`)
          await page.keyboard.press('Escape'); await settle(app)
          if (label === 'Outfit name') await page.getByLabel('Close Fit Gen').click()
        }
        // A field further down scrolls into view inside the sheet, which stays where it is
        await app.tab('Closet'); await app.text('Shirt').click(); await settle(app)
        const top = async () => (await sheet(app).getByLabel('Close', {exact: true}).boundingBox()).y
        const before = await top()
        await page.getByLabel('Edit notes').click(); await keyboard(336); await settle(app, 700)
        const notes = await page.getByLabel('Notes', {exact: true}).boundingBox()
        assert.ok(notes.y + notes.height < 844 - 336, `${kind}: the notes are above the keyboard`)
        assert.ok(Math.abs(await top() - before) < 1, `${kind}: the garment sheet stays still`)
      } finally { await phone.close() }
    }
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

  async 'Guided Fit only calls an outfit clean & ready when it is'({open: start}) {
    const app = await (await start()).seed({
      clothing: [
        item('1', 'Shirt'), item('2', 'Jeans', {category: 'bottoms'}),
        item('3', 'Bag Tee', {location: 'in_transit_bag'}), item('4', 'Wet Jeans', {category: 'bottoms', status: 'in_laundry'}),
        item('5', 'Worn Tee', {status: 'worn', wearCount: 1}), item('6', 'Home Jeans', {category: 'bottoms', location: 'calamba_home'}),
        item('7', 'Lost Cap', {category: 'accessories', status: 'misplaced'}),
      ],
      saved_outfits: [
        outfit('Clean', {topId: '1', bottomId: '2'}), outfit('Packed', {topId: '3', bottomId: '2'}),
        outfit('Wet', {topId: '1', bottomId: '4'}), outfit('Mixed', {topId: '5', bottomId: '6', accessoriesId: '7'}),
        outfit('Worn', {topId: '5', bottomId: '2'}),
      ],
      wear_history: [],
    })
    const {page} = app
    const shown = text => page.getByText(text).filter({visible: true})
    const names = ['Clean', 'Packed', 'Wet', 'Mixed', 'Worn']
    const recap = async name => {
      await app.tab('Outfits'); await page.getByRole('tab', {name: /^Lookbook/}).click(); await settle(app)
      await page.getByRole('button', {name: 'Review / Swap'}).nth(names.indexOf(name)).click()
      await shown('Here is your outfit today.').waitFor(); await settle(app)
    }
    const says = {
      Clean: ['All 2 pieces are clean & ready', 'White · Clean'],
      Packed: ['All 2 pieces are clean & ready', 'White · Clean'],
      Wet: ["1 piece isn't available right now (tap to swap)", 'White · In Laundry'],
      Mixed: ["2 pieces aren't available, 1 re-worn (tap to swap)", 'White · Clean · At Calamba Home', 'White · Misplaced'],
      Worn: ['Includes 1 re-worn piece (tap to swap)', 'White · Worn · 1x → 2x'],
    }
    for (const name of names) {
      await recap(name)
      for (const text of says[name]) {
        assert.ok(await page.getByText(text, {exact: true}).filter({visible: true}).count(), `${name} should say: ${text}`)
      }
      if (!says[name][0].startsWith('All')) assert.equal(await shown(/clean & ready/).count(), 0, `${name} is not clean & ready`)
      await app.reload()
    }
  },

  async 'a saved outfit only logs clothes that still exist'({open: start}) {
    const app = await (await start()).seed({
      clothing: [item('1', 'Shirt'), item('2', 'Jeans', {category: 'bottoms'})],
      saved_outfits: [
        outfit('Emptied'), outfit('Leftovers', {topId: 'gone', bottomId: 'gone too'}),
        outfit('Partly', {topId: '1', bottomId: 'gone', shoesId: ''}),
      ],
      wear_history: [],
    })
    const {page} = app
    const history = async () => JSON.parse(await db.get(page, 'wear_history') ?? '[]')
    const wear = page.getByRole('button', {name: 'Wear This'})
    await app.tab('Outfits'); await page.getByRole('tab', {name: /^Lookbook/}).click(); await settle(app)
    assert.equal(await page.getByText(/^These clothes are no longer in your closet/).count(), 2)
    for (const i of [0, 1]) {
      assert.equal(await wear.nth(i).getAttribute('aria-disabled'), 'true')
      await wear.nth(i).click({force: true}); await settle(app, 600)
      assert.equal(await page.getByRole('status').count(), 0, 'nothing is logged')
      assert.deepEqual(await history(), [])
    }

    assert.notEqual(await wear.nth(2).getAttribute('aria-disabled'), 'true')
    await wear.nth(2).click(); await page.getByText('Logged "Partly" as worn').waitFor(); await settle(app, 600)
    assert.deepEqual((await history()).map(log => log.itemIds), [['1']])

    // The emptied one can still be rebuilt from the first step.
    await page.getByRole('button', {name: 'Review / Swap'}).first().click()
    await page.getByText('"Emptied" has no pieces left, so pick new ones').waitFor()
    await page.getByText('What will you wear today?').waitFor()
  },

  async 'a saved outfit with a misplaced piece is not ready'({open: start}) {
    const app = await (await start()).seed({
      clothing: [item('1', 'Shirt'), item('2', 'Jeans', {category: 'bottoms'}), item('3', 'Lost Jeans', {category: 'bottoms', status: 'misplaced'})],
      saved_outfits: [outfit('Lost', {topId: '1', bottomId: '3'}), outfit('Fine', {topId: '1', bottomId: '2'})],
    })
    const {page} = app
    await app.tab('Outfits'); await page.getByRole('tab', {name: /^Lookbook/}).click(); await settle(app)
    assert.deepEqual(await page.getByText(/^(Piece Misplaced|Ready at .*)$/).allInnerTexts(), ['Piece Misplaced', 'Ready at Batangas Dorm'])
  },

  async 'the buttons on Home show their full names on any phone'({open: start}) {
    const app = await (await start()).start()
    for (const width of [320, 344, 360, 375, 390]) {
      await app.page.setViewportSize({width, height: 640}); await settle(app)
      for (const label of ['Get Dressed', 'Pack Bag', 'Add Clothes']) {
        assert.ok(await app.text(label).evaluate(el => el.scrollWidth <= el.clientWidth), `${label} is cut off at ${width}`)
      }
    }
  },

  async 'the top of every tab is the plain background color'({open: start}) {
    const app = await start(), {page} = app
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {insets: {top: 59, topMax: 59}}) // an iPhone's clock
    await app.seed({clothing: Array.from({length: 20}, (_, i) => item(String(i), 'Shirt ' + i))})
    /** How far the left edge, from the clock to the title, is from #F6F5F0. */
    const off = async () => {
      const shot = (await page.screenshot()).toString('base64')
      return page.evaluate(async shot => {
        const image = new Image()
        image.src = 'data:image/png;base64,' + shot
        await image.decode()
        const canvas = document.createElement('canvas'), draw = canvas.getContext('2d')
        canvas.width = 1; canvas.height = 100
        draw.drawImage(image, -4, 0)
        return Math.max(...draw.getImageData(0, 0, 1, 100).data.map((v, n) => Math.abs(v - [246, 245, 240, 255][n % 4])))
      }, shot)
    }
    for (const place of ['batangas_dorm', 'calamba_home']) {
      await db.put(page, {current_location: place}); await app.reload()
      for (const tab of ['Home', 'Closet', 'Outfits', 'Settings']) {
        await app.tab(tab); await settle(app)
        assert.equal(await off(), 0, `${tab} at ${place}`)
      }
    }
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
