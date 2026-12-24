// Quick look: holding a Closet card shows the piece big, with a menu, without opening its full sheet.
import assert from 'node:assert/strict'
import {db, drive, item, photo, run} from './helpers.mjs'

const places = {batangas_dorm: 'Taft Condo', calamba_home: 'Calamba Home', in_transit_bag: 'Weekend Bag'}
const yesterday = new Date(Date.now() - 86_400_000).toISOString()
const polo = item('polo', 'Red Polo', {brand: 'Penshoppe', color: 'Red', notes: 'Collar needs ironing', imageUrl: photo})
const jeans = item('jeans', 'Blue Jeans', {category: 'bottoms', color: 'Indigo', brand: 'Levis', notes: 'Hem is loose', status: 'worn', wearCount: 2, lastWornAt: yesterday, imageUrl: photo})
const wet = item('wet', 'Gym Shorts', {category: 'bottoms', status: 'in_laundry', wearCount: 3, lastWornAt: yesterday})
const packed = item('packed', 'Travel Hoodie', {category: 'outerwear', location: 'in_transit_bag', status: 'in_laundry', wearCount: 3})
const briefs = item('briefs', 'Briefs', {category: 'underwear', imageUrl: photo})
const socks = item('socks', 'Ankle Socks', {category: 'underwear', imageUrl: photo})
const closet = [polo, jeans, wet, packed, briefs, socks]
const MENU = ['Wear', 'Wear Again', 'To Laundry', 'Mark Clean', 'Pack in Bag', 'Take Out of Bag', 'Edit', 'See Details', 'Delete']

/** Opens the Closet with these clothes, and adds ways to hold a card. */
async function start(app, clothing = closet) {
  const {page} = app
  await app.seed({clothing, saved_outfits: [], wear_history: [], location_names: places})
  await app.tab('Closet'); await page.waitForTimeout(500)
  const button = name => page.getByRole('button', {name, exact: true})
  const dialogs = page.getByRole('dialog')
  const peek = dialogs.filter({has: button('See Details')})
  return Object.assign(app, {
    dialogs, peek,
    details: dialogs.filter({hasText: 'Duplicate'}),
    settle: (ms = 500) => page.waitForTimeout(ms),
    choose: name => peek.getByRole('button', {name, exact: true}).click(),
    card: name => page.getByRole('button').filter({hasText: name}).filter({visible: true}).first(),
    /** The middle of something, once it is clear of the header and the tab bar. */
    async middle(target) {
      await target.evaluate(el => el.scrollIntoView({block: 'center', behavior: 'instant'})); await page.waitForTimeout(150)
      const box = await target.boundingBox()
      return {x: box.x + box.width / 2, y: box.y + box.height / 2}
    },
    /** One finger on the screen: down at a spot, then moved, then up. */
    async finger({x, y}) {
      const cdp = await page.context().newCDPSession(page)
      const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints})
      await send('touchStart', [{x, y}])
      return {
        async move(by) {
          for (let i = 1; i <= 10; i++) { await send('touchMove', [{x, y: y + by * i / 10}]); await page.waitForTimeout(16) }
        },
        async up() { await send('touchEnd', []); await cdp.detach() },
      }
    },
    async mouse({x, y}) { await page.mouse.move(x, y); await page.mouse.down(); return {up: () => page.mouse.up()} },
    /** Holds a card until its pop-up shows, then lets go. */
    async hold(name, press = app.mouse) {
      const held = await press(await app.middle(app.card(name)))
      await page.waitForTimeout(500)
      await page.getByRole('dialog', {name, exact: true}).waitFor() // before letting go
      await held.up(); await page.waitForTimeout(600)
      assert.deepEqual([await peek.count(), await dialogs.count()], [1, 1], `only ${name}'s pop-up is open after letting go`)
    },
    async closed(why) {
      await dialogs.first().waitFor({state: 'detached'}).catch(() => assert.fail(`still open: ${why}`))
      await page.waitForTimeout(300)
      assert.equal(await dialogs.count(), 0, why)
      assert.equal(await app.onTab(), 'Closet', why)
    },
    onTab: () => page.getByRole('tab', {selected: true}).filter({hasText: /^(Home|Closet|Outfits|Settings)$/}).innerText(),
    /** Everything saved. The revision goes up with every save, even of the same thing. */
    async saved() {
      await page.waitForTimeout(400)
      return {
        clothing: JSON.parse(await db.get(page, 'clothing')),
        history: JSON.parse(await db.get(page, 'wear_history') ?? '[]'),
        revision: await db.get(page, 'revision'),
      }
    },
    async undo() { await page.getByRole('status').getByText('Undo', {exact: true}).click() },
  })
}
/** The same on a phone, where a long press also has a meaning to the browser. */
async function onPhone({context, server}, test, clothing) {
  const phone = await context.browser().newContext({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true})
  try { await test(await start(drive(await phone.newPage(), server.origin), clothing)) } finally { await phone.close() }
}
/** The clothing list with one piece changed, and nothing else. */
const withChange = ({clothing}, id, patch) => clothing.map(i => i.id === id ? {...i, ...patch} : i)

await run('peek', {
  async 'holding a card opens its pop-up, which stays after letting go'(tools) {
    const both = async (app, press, tap) => {
      await app.hold('Red Polo', press)
      await app.page.keyboard.press('Escape'); await app.closed('Escape')
      // The hold must not use up the next tap
      const {x, y} = await app.middle(app.card('Red Polo'))
      await tap(x, y); await app.details.waitFor(); await app.settle()
      assert.deepEqual([await app.peek.count(), await app.dialogs.count()], [0, 1], 'a tap opens the full sheet')
    }
    const app = await start(await tools.open())
    await both(app, app.mouse, (x, y) => app.page.mouse.click(x, y))
    await onPhone(tools, phone => both(phone, phone.finger, (x, y) => phone.page.touchscreen.tap(x, y)))
  },

  async 'it shows the piece big, with everything about it'({open}) {
    const app = await start(await open()), {page} = app
    await app.hold('Blue Jeans')
    const picture = await page.getByTestId('peek-picture').boundingBox()
    assert.ok(picture.width >= 144 && picture.height >= 144, `the picture is ${picture.width}x${picture.height}`)
    assert.equal(await page.getByTestId('peek-picture').locator('img').getAttribute('src'), photo)
    const text = (await app.peek.innerText()).toLowerCase()
    for (const fact of ['Blue Jeans', 'Levis', 'Indigo', 'Worn', 'Taft Condo', 'Hem is loose', 'Yesterday']) {
      assert.ok(text.includes(fact.toLowerCase()), `${fact} is missing from: ${text}`)
    }
    assert.match(text, /\b2\s?(x|times)\b/, 'times worn')
    await page.keyboard.press('Escape'); await app.closed('Escape')
    for (const name of ['Briefs', 'Ankle Socks']) {
      await app.hold(name)
      assert.ok(await app.peek.getByTestId('garment-badge').first().isVisible(), `${name} has its badge`)
      assert.equal(await app.peek.locator('img').count(), 0, `${name} has no photo`)
      await page.keyboard.press('Escape'); await app.closed('Escape')
    }
  },

  async 'the menu fits what the piece needs'({open}) {
    const app = await start(await open())
    for (const [name, ...menu] of [
      ['Red Polo', 'Wear', 'Pack in Bag'], ['Blue Jeans', 'Wear Again', 'To Laundry', 'Pack in Bag'],
      ['Gym Shorts', 'Mark Clean', 'Pack in Bag'], ['Travel Hoodie', 'Mark Clean', 'Take Out of Bag'],
    ]) {
      await app.hold(name)
      const shown = []
      for (const label of MENU) if (await app.peek.getByRole('button', {name: label, exact: true}).count()) shown.push(label)
      assert.deepEqual(shown, [...menu, 'Edit', 'See Details'], name)
      await app.page.keyboard.press('Escape'); await app.closed('Escape')
    }
  },

  async 'Wear, To Laundry and Mark Clean save, and Undo takes them back'({open}) {
    const app = await start(await open())
    for (const [name, id, action, patch] of [
      ['Red Polo', 'polo', 'Wear', {status: 'worn', wearCount: 1}],
      ['Blue Jeans', 'jeans', 'To Laundry', {status: 'in_laundry'}],
      ['Gym Shorts', 'wet', 'Mark Clean', {status: 'clean', wearCount: 0}],
    ]) {
      const before = await app.saved()
      await app.hold(name); await app.choose(action)
      const after = await app.saved()
      if (action === 'Wear') {
        patch.lastWornAt = after.clothing.find(i => i.id === id).lastWornAt
        assert.ok(Math.abs(Date.now() - Date.parse(patch.lastWornAt)) < 60_000, 'worn just now')
      }
      assert.deepEqual(after.clothing, withChange(before, id, patch), action)
      assert.deepEqual(after.history.map(entry => entry.itemIds), action === 'Wear' ? [[id]] : [], `${action} in the wear history`)
      await app.undo()
      const undone = await app.saved()
      assert.deepEqual([undone.clothing, undone.history], [before.clothing, before.history], `${action} undone`)
    }
  },

  async 'Wear Again asks first'({open}) {
    const app = await start(await open())
    const before = await app.saved(), yes = app.page.getByRole('dialog').getByText('Yes, wear it again', {exact: true})
    await app.hold('Blue Jeans'); await app.choose('Wear Again')
    await yes.waitFor(); await app.settle(600)
    assert.deepEqual(await app.saved(), before, 'nothing changes while it asks')
    await app.page.getByRole('dialog').getByText('Cancel', {exact: true}).click(); await yes.waitFor({state: 'detached'})
    assert.deepEqual(await app.saved(), before, 'nor after Cancel')
    if (await app.dialogs.count()) { await app.page.keyboard.press('Escape'); await app.closed('Escape') }
    await app.hold('Blue Jeans'); await app.choose('Wear Again')
    await yes.waitFor(); await app.settle(600); await yes.click()
    const after = await app.saved(), {lastWornAt} = after.clothing.find(i => i.id === 'jeans')
    assert.ok(lastWornAt > yesterday)
    assert.deepEqual(after.clothing, withChange(before, 'jeans', {wearCount: 3, lastWornAt}))
    assert.deepEqual(after.history.map(entry => entry.itemIds), [['jeans']])
  },

  async 'packing and taking out only move the piece'({open}) {
    const app = await start(await open()), {page} = app
    const move = async (name, id, action, location, place) => {
      const before = await app.saved()
      await app.hold(name); await app.choose(action)
      await page.getByRole('status').getByText(`Moved to ${place}`, {exact: true}).waitFor()
      const after = await app.saved()
      assert.deepEqual([after.clothing, after.history], [withChange(before, id, {location}), before.history], action)
      await app.undo()
      assert.deepEqual((await app.saved()).clothing, before.clothing, `${action} undone`)
    }
    await move('Blue Jeans', 'jeans', 'Pack in Bag', 'in_transit_bag', 'Weekend Bag')
    await move('Travel Hoodie', 'packed', 'Take Out of Bag', 'batangas_dorm', 'Taft Condo')
    // Out of the bag means to wherever the switch says you are
    await page.getByRole('radio', {name: 'Calamba Home'}).filter({visible: true}).click(); await app.settle()
    await move('Travel Hoodie', 'packed', 'Take Out of Bag', 'calamba_home', 'Calamba Home')
  },

  async 'Edit and See Details open that piece'({open}) {
    const app = await start(await open()), {page} = app
    await app.hold('Red Polo'); await app.choose('Edit')
    await page.getByText('Edit Piece', {exact: true}).filter({visible: true}).waitFor(); await app.settle(700)
    assert.equal(await page.getByPlaceholder(/Airism/).inputValue(), 'Red Polo')
    assert.equal(await app.peek.count(), 0, 'the pop-up is gone')
    await page.goBack(); await app.closed('Back from Edit')
    await app.hold('Blue Jeans'); await app.choose('See Details')
    await app.details.waitFor(); await app.settle(700)
    assert.deepEqual([await app.peek.count(), await app.dialogs.count()], [0, 1])
    await page.getByRole('dialog', {name: 'Blue Jeans', exact: true}).getByRole('button', {name: 'Worn', exact: true, pressed: true}).waitFor()
    await page.goBack(); await app.closed('Back from See Details')
  },

  async 'a tap outside, Escape, Back and a pull close only the pop-up, and save nothing'(tools) {
    await onPhone(tools, async app => {
      const {page} = app, before = await app.saved()
      const pull = async by => {
        const finger = await app.finger(await app.middle(page.getByTestId('peek-picture')))
        await finger.move(by); await page.waitForTimeout(120); await finger.up(); await app.settle()
      }
      for (const [why, close] of [
        ['a tap outside', () => page.touchscreen.tap(6, 6)], ['Escape', () => page.keyboard.press('Escape')],
        ['Back', () => page.goBack()], ['a pull', () => pull(260)],
      ]) {
        await app.hold('Blue Jeans', app.finger)
        if (why === 'a pull') { await pull(25); assert.equal(await app.peek.count(), 1, 'a small pull does not close it') }
        await close(); await app.closed(why)
      }
      assert.deepEqual(await app.saved(), before)
      await page.goBack(); await app.settle()
      assert.equal(await app.onTab(), 'Home', 'no dead steps are left for Back')
    })
  },

  async 'letting go chooses nothing, wherever the finger is and however long it held'(tools) {
    await onPhone(tools, async app => {
      const {page} = app, before = await app.saved()
      // Low on the screen the menu appears under the finger; at the edge, the way out does
      for (const wait of [480, 700, 1100]) for (const [x, y] of [[120, 560], [120, 610], [120, 655], [120, 700], [24, 560]]) {
        const held = await app.finger({x, y})
        await page.waitForTimeout(wait); await held.up(); await app.settle(350)
        assert.deepEqual([await app.peek.count(), await app.dialogs.count()], [1, 1], `still open after ${wait} ms at ${x}, ${y}`)
        await page.keyboard.press('Escape'); await app.closed('Escape')
      }
      assert.deepEqual(await app.saved(), before)
      // A tap of its own counts at once
      const held = await app.finger({x: 120, y: 560}); await page.waitForTimeout(550); await held.up()
      const row = await app.peek.getByRole('button', {name: 'Pack in Bag', exact: true}).boundingBox()
      await page.touchscreen.tap(row.x + 40, row.y + 20); await app.closed('a quick choice')
      assert.equal((await app.saved()).clothing.filter(i => i.location === 'in_transit_bag').length, 1)
    }, Array.from({length: 16}, (_, i) => item('s' + i, `Shirt ${i}`)))
  },

  async 'on a very short screen it scrolls, and pulling from the top closes it'(tools) {
    await onPhone(tools, async app => {
      const {page} = app
      await page.setViewportSize({width: 390, height: 440}); await app.settle()
      await app.hold('Blue Jeans', app.finger)
      const see = app.peek.getByRole('button', {name: 'See Details', exact: true}), spot = {x: 200, y: 120}
      const drag = async by => { const finger = await app.finger(spot); await finger.move(by); await page.waitForTimeout(120); await finger.up(); await app.settle() }
      const start = (await see.boundingBox()).y
      await drag(-100); assert.ok((await see.boundingBox()).y < start - 50, 'it scrolls')
      await drag(60); assert.equal(await app.peek.count(), 1, 'scrolling back up does not close it')
      await app.peek.getByTestId('peek-picture').evaluate(el => el.scrollIntoView({block: 'end'}))
      await page.evaluate(() => { for (const el of document.querySelectorAll('[role=dialog] *')) if (el.scrollTop) el.scrollTop = 0 })
      await drag(180); await app.closed('a pull from the top')
    })
  },

  async 'scrolling, the Wear button and Pack Bag never open it'(tools) {
    await onPhone(tools, async app => {
      const {page} = app, card = app.card('Shirt 6'), from = await app.middle(card)
      const finger = await app.finger(from)
      await page.waitForTimeout(100); await finger.move(-150); await app.settle(600)
      assert.equal(await app.dialogs.count(), 0, 'while scrolling')
      await finger.up(); await app.settle()
      assert.equal(await app.dialogs.count(), 0, 'after scrolling')
      const box = await card.boundingBox()
      assert.ok(box.y + box.height / 2 < from.y - 60, 'the list did scroll')

      const wear = await app.finger(await app.middle(page.getByRole('button', {name: 'Wear Shirt 9', exact: true}).filter({visible: true})))
      await app.settle(600); assert.equal(await app.dialogs.count(), 0, 'while holding Wear')
      await wear.up(); await app.settle(); assert.equal(await app.dialogs.count(), 0, 'after holding Wear')

      await page.getByLabel('Pack bag').click(); await app.settle(700)
      const packing = page.getByRole('checkbox').filter({hasText: 'Shirt 2'}).filter({visible: true}).first()
      const held = await app.finger(await app.middle(packing))
      await app.settle(600); assert.deepEqual([await app.peek.count(), await app.dialogs.count()], [0, 1], 'while holding a card in Pack Bag')
      await held.up(); await app.settle(); assert.deepEqual([await app.peek.count(), await app.dialogs.count()], [0, 1], 'only Pack Bag is open')
    }, Array.from({length: 16}, (_, i) => item('s' + i, `Shirt ${i}`.replace(/^Shirt (\d\d)$/, 'Tee $1'))))
  },

  async 'everything can be reached on small and sideways screens, whatever the piece is called'({open}) {
    const endless = 'Pneumonoultramicroscopicsilicovolcanoconiosis'.repeat(2)
    const long = {brand: endless, notes: `${endless} ${'Wash cold and hang to dry. '.repeat(30)}`.trim()}
    const names = [`Hand-me-down ${endless} long-sleeved polo from the school fair`, `Socks ${endless} with the small hole`]
    const app = await start(await open(), [
      {...jeans, ...long, name: names[0]}, {...socks, ...long, name: names[1], location: 'in_transit_bag', status: 'worn', wearCount: 12},
    ])
    for (const [width, height] of [[390, 844], [320, 568], [500, 320], [568, 320], [600, 320], [844, 390], [1280, 800]]) {
      await app.page.setViewportSize({width, height}); await app.settle()
      for (const [name, place] of [[names[0], 'Pack in Bag'], [names[1], 'Take Out of Bag']]) {
        const where = `${name.slice(0, 5)} at ${width}x${height}`
        await app.hold(name)
        const layout = await app.peek.evaluate(dialog => {
          const pic = dialog.querySelector('[data-testid=peek-picture]')?.getBoundingClientRect()
          const info = dialog.querySelector('[data-testid=peek-info]')?.getBoundingClientRect()
          const see = [...dialog.querySelectorAll('[role=button]')].find(el => el.textContent.trim() === 'See Details')?.getBoundingClientRect()
          return {cardBottom: info.bottom, cardRight: Math.max(pic.right, info.right), menuTop: see.top, menuLeft: see.left}
        })
        if (width === 500 || width === 568) assert.ok(layout.menuTop >= layout.cardBottom - 2, `stacks vertically at ${where}`)
        if (width === 844) assert.ok(layout.menuLeft >= layout.cardRight - 2, `stays side by side at ${where}`)
        const problems = await app.peek.evaluate(dialog => {
          const problems = [], badge = '[data-testid=garment-badge]'
          const parts = [...dialog.querySelectorAll('*')].filter(el => {
            const {width, height} = el.getBoundingClientRect()
            if (width < 2 || height < 2 || el.parentElement.closest(`${badge}, [dir=auto]`)) return false
            return el.matches(`button, [role=button], [data-testid=peek-picture], ${badge}`) || [...el.childNodes].some(n => n.nodeType === 3 && n.data.trim())
          })
          for (const el of parts) {
            const what = el.dataset.testid ?? el.textContent.slice(0, 20)
            for (const block of ['start', 'end']) {
              el.scrollIntoView({block, inline: 'nearest', behavior: 'instant'})
              const box = el.getBoundingClientRect()
              // Inside the screen, and inside every part that cuts off what sticks out
              const views = [{left: 0, top: 0, right: innerWidth, bottom: innerHeight}]
              for (let p = el.parentElement; p; p = p.parentElement) {
                const {overflowY} = getComputedStyle(p)
                if (overflowY !== 'visible' && p !== document.body && p !== document.documentElement) views.push(p.getBoundingClientRect())
                // A script can scroll these; a finger can't
                if (/hidden|clip/.test(overflowY) && (p.scrollTop || p.scrollLeft)) { problems.push(`${what}: out of a finger's reach`); p.scrollTo(0, 0) }
              }
              for (const view of views) {
                if (box.left < view.left - 1 || box.right > view.right + 1) problems.push(`${what}: cut off at the side`)
                if (block === 'start' ? box.top < view.top - 1 : box.bottom > view.bottom + 1) problems.push(`${what}: its ${block} is cut off`)
              }
            }
          }
          return [...new Set(problems)]
        })
        assert.deepEqual(problems, [], where)
        for (const label of ['Wear Again', 'To Laundry', place, 'Edit', 'See Details']) {
          const {tall, reachable} = await app.peek.getByRole('button', {name: label, exact: true}).evaluate(el => {
            el.scrollIntoView({block: 'nearest', behavior: 'instant'})
            const box = el.getBoundingClientRect()
            return {tall: box.height, reachable: el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))}
          })
          assert.ok(tall >= 43.5, `${label} is ${tall}px tall, ${where}`)
          assert.ok(reachable, `${label} is covered, ${where}`)
        }
        await app.page.keyboard.press('Escape'); await app.closed('Escape')
      }
    }
  },

  async 'holding gives one short tick, on phones that allow it'({open}) {
    const app = await open()
    await app.page.addInitScript(() => { window.ticks = []; navigator.vibrate = pattern => ticks.push(pattern) })
    await start(app); await app.page.evaluate(() => { ticks.length = 0 })
    await app.hold('Red Polo'); assert.deepEqual(await app.page.evaluate(() => ticks), [18])
  },

  async 'the card leaves its place while its big version shows, and is back in it afterwards'({open}) {
    const app = await start(await open()), {page} = app
    const seen = () => app.card('Red Polo').evaluate(el => { for (let o = 1; ; el = el.parentElement) { if (!el) return o; o *= +getComputedStyle(el).opacity } })
    const spot = () => app.card('Red Polo').boundingBox(), before = await spot()
    for (const [why, close] of [
      ['Escape', () => page.keyboard.press('Escape')], ['Escape halfway', () => page.keyboard.press('Escape')],
      ['a choice', () => app.choose('Pack in Bag')],
    ]) {
      if (why === 'Escape halfway') {
        const held = await app.mouse(await app.middle(app.card('Red Polo')))
        await page.getByRole('dialog', {name: 'Red Polo', exact: true}).waitFor(); await page.waitForTimeout(60)
        await close(); await held.up()
      } else {
        await app.hold('Red Polo'); assert.equal(await seen(), 0, 'not in two places at once')
        await close()
      }
      await app.closed(why); await app.settle()
      assert.equal(await seen(), 1, `back after ${why}`)
      if (why !== 'a choice') assert.deepEqual(await spot(), before, `the same place and size after ${why}`)
    }
  },

  async 'pulling down animates back to the card, and closes right away with reduced motion'(tools) {
    await onPhone(tools, async app => {
      const {page} = app
      const spot = () => app.card('Blue Jeans').boundingBox()
      await app.middle(app.card('Blue Jeans'))
      const before = await spot()
      await app.hold('Blue Jeans', app.finger)
      const finger = await app.finger(await app.middle(page.getByTestId('peek-picture')))
      await finger.move(220)
      await page.waitForTimeout(80)
      const started = Date.now()
      await finger.up()
      await page.waitForTimeout(100)
      assert.equal(await app.dialogs.count(), 1, 'still animating back after 100ms')
      await app.dialogs.first().waitFor({state: 'detached'})
      const elapsed = Date.now() - started
      assert.ok(elapsed >= 180 && elapsed < 1200, `pull-down return took ${elapsed}ms`)
      await app.settle(300)
      assert.deepEqual(await spot(), before, 'card is back in its exact spot')

      await page.emulateMedia({reducedMotion: 'reduce'})
      await app.hold('Blue Jeans', app.finger)
      const reduced = await app.finger(await app.middle(page.getByTestId('peek-picture')))
      await reduced.move(220)
      await page.waitForTimeout(80)
      const t0 = Date.now()
      await reduced.up()
      await app.dialogs.first().waitFor({state: 'detached'})
      const fast = Date.now() - t0
      assert.ok(fast < 200, `reduced-motion pull closed in ${fast}ms`)
    })
  },

  async 'it opens and closes with reduced motion'({open}) {
    const app = await open(), {page} = app
    await page.emulateMedia({reducedMotion: 'reduce'}); await start(app)
    for (const [why, close] of [['Escape', () => page.keyboard.press('Escape')], ['Back', () => page.goBack()], ['a click outside', () => page.mouse.click(6, 6)]]) {
      await app.hold('Red Polo'); await close(); await app.closed(why)
    }
    await app.hold('Red Polo'); await app.choose('Wear')
    assert.equal((await app.saved()).clothing.find(i => i.id === 'polo').status, 'worn')
  },
}, {parallel: 2})
