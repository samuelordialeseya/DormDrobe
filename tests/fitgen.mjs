// Fit Gen: the whole outfit on one screen, and changing it by shuffling, swiping and tapping.
import assert from 'node:assert/strict'
import {db, item, run} from './helpers.mjs'

const piece = (id, name, category = 'tops', extra) => item(id, name, {category, ...extra})
const closet = [
  piece('t1', 'Red Polo'), piece('t2', 'White Tee'), piece('t3', 'Navy Shirt'),
  piece('b1', 'Blue Jeans', 'bottoms'), piece('b2', 'Shorts', 'bottoms'), piece('b3', 'Chinos', 'bottoms'),
  piece('f1', 'Sneakers', 'footwear'), piece('f2', 'Boots', 'footwear'),
  piece('o1', 'Hoodie', 'outerwear'), piece('a1', 'Cap', 'accessories'),
  piece('s1', 'Ankle Socks', 'underwear'), piece('u1', 'Briefs', 'underwear'),
]

async function start(open, clothing = closet, records = {}) {
  const app = await (await open()).seed({clothing, saved_outfits: [], wear_history: [], ...records}), {page} = app
  const spot = label => page.getByRole('button', {name: new RegExp(`^${label}:`)}).filter({visible: true})
  await app.tab('Outfits'); await app.text('Fit Gen').click(); await page.waitForTimeout(400)
  return Object.assign(app, {
    spot, settle: (ms = 500) => page.waitForTimeout(ms),
    /** The piece shown in a spot. */
    async on(label) { return (await spot(label).getAttribute('aria-label')).match(/: ([^,.]+)/)[1] },
    /** The pictures on show in a spot's row: the middle one, and how many peek in beside it. */
    async shown(label) {
      const box = await spot(label).boundingBox()
      return page.evaluate(({x, y, width, height}) => {
        const seen = [...document.querySelectorAll('img')].map(img => ({src: img.src, box: img.getBoundingClientRect()}))
          .filter(({box}) => box.width && box.right > 0 && box.left < innerWidth && Math.abs(box.y + box.height / 2 - y - height / 2) < 8)
        const off = ({box}) => Math.abs(box.x + box.width / 2 - x - width / 2)
        const middle = seen.sort((a, b) => off(a) - off(b))[0]
        return {src: decodeURIComponent(middle.src).replace('#', '%23'), off: off(middle), left: seen.filter(s => s !== middle && s.box.x < x).length, right: seen.filter(s => s !== middle && s.box.x > x).length}
      }, box)
    },
    async tap(label) { await spot(label).click(); await page.getByRole('dialog').waitFor(); await page.waitForTimeout(400) },
    async add(label) {
      await page.getByLabel('Add to this outfit').click(); await page.waitForTimeout(400)
      await page.getByRole('dialog').getByText(label, {exact: true}).click(); await page.waitForTimeout(400)
    },
    /** Moves a finger across a spot. */
    async swipe(label, dx, dy = 0) {
      const box = await spot(label).boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2
      const cdp = await page.context().newCDPSession(page)
      const touch = (type, by) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x: x + dx * by, y: y + dy * by}]})
      await touch('touchStart', 0)
      for (let i = 1; i <= 8; i++) { await touch('touchMove', i / 8); await page.waitForTimeout(16) }
      await touch('touchEnd'); await cdp.detach(); await page.waitForTimeout(600)
    },
  })
}

await run('fitgen', {
  async 'the whole outfit and its buttons fit on the screen'({open}) {
    const app = await start(open), {page} = app
    for (const [width, height] of [[360, 640], [390, 844], [430, 932]]) {
      await page.setViewportSize({width, height}); await app.settle()
      const tabs = await page.getByRole('tablist').filter({has: page.getByRole('tab', {name: 'Home'})}).boundingBox()
      const wear = await app.text('Wear Today').boundingBox(), add = await page.getByLabel('Add to this outfit').boundingBox()
      for (const label of ['Top', 'Bottom', 'Shoes']) {
        const box = await app.spot(label).boundingBox()
        assert.ok(box.y > 60 && box.y + box.height < add.y, `${label} is in full view at ${width}x${height}`)
      }
      assert.ok(wear.y + wear.height < tabs.y, `the buttons are above the tab bar at ${width}x${height}`)
    }
    await page.setViewportSize({width: 320, height: 568}); await app.settle()
    assert.ok(await app.text('Wear Today').evaluate(el => el.scrollWidth <= el.clientWidth), 'Wear Today is not cut off')
  },

  async 'swiping changes one piece, and only sideways'({open}) {
    const app = await start(open), {page} = app
    await app.swipe('Top', -120); assert.equal(await app.on('Top'), 'White Tee')
    await app.swipe('Top', 120); assert.equal(await app.on('Top'), 'Red Polo')
    await app.swipe('Top', 120); assert.equal(await app.on('Top'), 'Navy Shirt', 'goes around at the ends')
    await app.swipe('Top', 10, 90); await app.swipe('Top', 20)
    assert.equal(await app.on('Top'), 'Navy Shirt', 'a pull down or a small nudge changes nothing')
    assert.deepEqual([await app.on('Bottom'), await app.on('Shoes')], ['Blue Jeans', 'Sneakers'])
    assert.equal(await page.getByRole('dialog').count(), 0, 'a swipe is not a tap')
    // The same with a mouse
    const box = await app.spot('Bottom').boundingBox(), y = box.y + box.height / 2
    await page.mouse.move(box.x + box.width / 2, y); await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 - 110, y, {steps: 8}); await page.mouse.up(); await app.settle(600)
    assert.equal(await app.on('Bottom'), 'Shorts')
    assert.equal(await page.getByRole('dialog').count(), 0, 'nor is a drag')
  },

  async 'the next clothes peek in from the sides, and can be tapped'({open}) {
    const picture = c => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9" fill="#${c}"/></svg>`)
    const app = await start(open, [
      ...['ff0000', '00ff00', '0000ff'].map((c, i) => piece('t' + i, c, 'tops', {imageUrl: picture(c)})),
      ...['aa0000', '00aa00'].map((c, i) => piece('b' + i, c, 'bottoms', {imageUrl: picture(c)})),
      piece('f', '123456', 'footwear', {imageUrl: picture('123456')}),
    ]), {page} = app
    const beside = async label => { const {left, right, off} = await app.shown(label); assert.ok(off < 2, `${label} is in the middle`); return [left, right] }
    assert.deepEqual([await beside('Top'), await beside('Bottom'), await beside('Shoes')], [[1, 1], [0, 1], [0, 0]])
    await app.swipe('Shoes', -120); assert.equal(await app.on('Shoes'), '123456', 'nothing to change to')
    assert.deepEqual(await beside('Shoes'), [0, 0])
    const box = await app.spot('Top').boundingBox()
    await page.mouse.click(12, box.y + box.height / 2); await app.settle()
    assert.equal(await app.on('Top'), '0000ff'); assert.deepEqual(await beside('Top'), [1, 1])
    await app.swipe('Bottom', -120); assert.deepEqual([await app.on('Bottom'), await beside('Bottom')], ['00aa00', [1, 0]])
    assert.equal(await page.getByRole('dialog').count(), 0)
  },

  async 'tapping a piece shows every choice, and pinned pieces stay when shuffling'({open}) {
    const app = await start(open), {page} = app
    await app.tap('Top')
    await page.getByRole('dialog').getByText('Navy Shirt', {exact: true}).click(); await app.settle()
    assert.equal(await app.on('Top'), 'Navy Shirt')
    const pin = page.getByRole('button', {name: 'Keep Navy Shirt when shuffling'})
    await pin.click(); assert.equal(await pin.getAttribute('aria-pressed'), 'true')
    await app.tap('Top'); await app.page.getByRole('button', {name: 'Keep when shuffling', pressed: true}).waitFor()
    await page.keyboard.press('Escape'); await app.settle()
    for (let i = 0; i < 6; i++) {
      const before = await app.on('Bottom')
      await app.text('Shuffle').click(); await app.settle(i % 2 ? 60 : 600) // also while the pieces still move
      assert.notEqual(await app.on('Bottom'), before, 'shuffled')
      assert.equal(await app.on('Top'), 'Navy Shirt', 'kept')
    }
  },

  async 'quick shuffles end on the right pictures'({open}) {
    const colors = ['ff0000', '00ff00', '0000ff', 'ffff00']
    const app = await start(open, [...colors.map((c, i) => piece('t' + i, c, 'tops', {
      imageUrl: 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9" fill="#${c}"/></svg>`),
    })), closet[3]])
    for (let i = 0; i < 9; i++) { await app.text('Shuffle').click(); await app.settle(40 * (i % 4)) }
    await app.settle(900)
    const name = await app.on('Top')
    assert.ok((await app.shown('Top')).src.includes('%23' + name), 'the picture is the piece it says')
  },

  async 'extras are added, saved to the Lookbook and removed'({open}) {
    const app = await start(open), {page} = app
    for (const label of ['Jacket', 'Accessory', 'Socks', 'Underwear']) await app.add(label)
    assert.equal(await page.getByLabel('Add to this outfit').count(), 0, 'nothing left to add')
    assert.deepEqual([await app.on('Top'), await app.on('Jacket')], ['Red Polo', 'Hoodie'], 'a jacket goes with a top')
    await app.text('Save').click(); await app.settle(); await app.text('Save Outfit').click(); await app.settle()
    await app.tap('Jacket'); await app.text('Remove').click(); await app.settle()
    await app.tap('Shoes'); await app.text('Remove').click(); await app.settle()
    assert.deepEqual([await app.spot('Jacket').count(), await app.spot('Shoes').count()], [0, 0])
    await app.text('Save').click(); await app.settle(); await app.text('Save Outfit').click(); await app.settle()
    const saved = JSON.parse(await db.get(page, 'saved_outfits'))
      .map(o => [o.topId, o.bottomId, o.outerwearId, o.shoesId, o.accessoriesId, o.socksId, o.underwearId])
    assert.deepEqual(saved.sort((a, b) => !a[2] - !b[2]), [['t1', 'b1', 'o1', 'f1', 'a1', 's1', 'u1'], ['t1', 'b1', null, null, 'a1', 's1', 'u1']])
  },

  async 'an empty spot says why, and worn clothes ask before they are worn again'({open}) {
    const app = await start(open, [piece('t1', 'Red Polo'), piece('b1', 'Blue Jeans', 'bottoms', {status: 'worn', wearCount: 1})]), {page} = app
    await app.text('No shoes here').waitFor() // none at all, so there are no worn ones to offer
    await page.getByRole('button', {name: 'Bottom: No clean bottoms. Show worn ones too'}).click(); await app.settle()
    assert.equal(await app.on('Bottom'), 'Blue Jeans')
    await app.text('Wear Today').click()
    await page.getByRole('dialog').waitFor()
    assert.equal(JSON.parse(await db.get(page, 'wear_history')).length, 0, 'asked first')
  },

  async 'only hoodies clean still makes an outfit'({open}) {
    const app = await start(open, [piece('o1', 'Hoodie', 'outerwear'), piece('o2', 'Blazer', 'outerwear'), piece('b1', 'Blue Jeans', 'bottoms')])
    await app.add('Jacket')
    assert.deepEqual([await app.on('Top'), await app.on('Jacket')], ['Hoodie', 'Blazer'], 'never the same piece twice')
    for (let i = 0; i < 4; i++) {
      await app.text('Shuffle').click(); await app.settle(400)
      assert.notEqual(await app.on('Top'), await app.on('Jacket'), 'shuffling unpinned outerwear never duplicates')
    }
  },

  async 'a pinned jacket stays in Jacket when only outerwear is available'({open}) {
    // Two outerwear pieces: pinning Blazer in Jacket keeps it there while bottoms still shuffle
    const app = await start(open, [
      piece('o1', 'Hoodie', 'outerwear'), piece('o2', 'Blazer', 'outerwear'),
      piece('b1', 'Blue Jeans', 'bottoms'), piece('b2', 'Shorts', 'bottoms'),
    ]), {page} = app
    await app.add('Jacket')
    assert.deepEqual([await app.on('Top'), await app.on('Jacket')], ['Hoodie', 'Blazer'])
    await app.tap('Jacket')
    await page.getByRole('button', {name: 'Keep when shuffling'}).click()
    await page.keyboard.press('Escape'); await app.settle()
    for (let i = 0; i < 6; i++) {
      const beforeBottom = await app.on('Bottom')
      await app.text('Shuffle').click(); await app.settle(350)
      assert.equal(await app.on('Jacket'), 'Blazer', 'pinned jacket stays in Jacket')
      assert.equal(await app.on('Top'), 'Hoodie', 'Top never steals the pinned jacket')
      assert.notEqual(await app.on('Bottom'), beforeBottom, 'unpinned bottom still shuffles')
    }

    // Three outerwear pieces: Top still shuffles among the remaining two without stealing Blazer
    const more = await start(open, [
      piece('o1', 'Hoodie', 'outerwear'), piece('o2', 'Blazer', 'outerwear'), piece('o3', 'Denim Jacket', 'outerwear'),
      piece('b1', 'Blue Jeans', 'bottoms'),
    ])
    await more.add('Jacket')
    await more.tap('Jacket')
    await more.page.getByRole('button', {name: 'Keep when shuffling'}).click()
    await more.page.keyboard.press('Escape'); await more.settle()
    const seenTops = new Set([await more.on('Top')])
    for (let i = 0; i < 5; i++) {
      await more.text('Shuffle').click(); await more.settle(350)
      const top = await more.on('Top')
      assert.equal(await more.on('Jacket'), 'Blazer', 'pinned jacket stays in Jacket with 3 outerwear')
      assert.notEqual(top, 'Blazer', 'Top never picks the pinned jacket')
      seenTops.add(top)
    }
    assert.deepEqual([...seenTops].sort(), ['Denim Jacket', 'Hoodie'], 'Top shuffles across the other outerwear')

    // Removing the Jacket slot frees the jacket back to Top
    await more.tap('Jacket')
    await more.text('Remove').click(); await more.settle()
    assert.equal(await more.spot('Jacket').count(), 0)
    const afterRemove = new Set([await more.on('Top')])
    for (let i = 0; i < 12 && !afterRemove.has('Blazer'); i++) {
      await more.text('Shuffle').click(); await more.settle(250)
      afterRemove.add(await more.on('Top'))
    }
    assert.ok(afterRemove.has('Blazer'), 'removing Jacket frees Blazer for Top')
  },

  async 'the outfit is still there after the Lookbook and Guided Fit'({open}) {
    const app = await start(open), {page} = app
    await app.swipe('Top', -120); await app.add('Accessory')
    await page.getByLabel('Close Fit Gen').click(); await page.getByRole('tab', {name: /^Lookbook/}).click()
    await page.getByRole('tab', {name: 'Get Dressed'}).click(); await app.text('Fit Gen').click(); await app.settle()
    assert.deepEqual([await app.on('Top'), await app.on('Accessory')], ['White Tee', 'Cap'])
    await page.getByLabel('Close Fit Gen').click()
    await app.text('Guided Fit').click(); await page.getByText('What will you wear today?').waitFor(); await app.settle(900)
    await page.goBack(); await app.settle(700)
    await app.text('Fit Gen').click(); await app.settle()
    assert.deepEqual([await app.on('Top'), await app.on('Accessory')], ['White Tee', 'Cap'])
  },

  async 'a big closet draws its choices in batches'({open}) {
    const app = await start(open, [...Array.from({length: 300}, (_, i) => piece('t' + i, 'Shirt ' + i)), closet[3]]), {page} = app
    await app.tap('Top')
    // Pieces without a photo also show their name in the row behind the sheet
    const choice = name => page.getByRole('dialog').getByText(name, {exact: true}).last()
    const drawn = () => page.getByRole('dialog').getByText(/^Shirt \d+$/).count()
    const first = await drawn()
    assert.ok(first < 40, `${first} drawn at once`)
    const box = await choice('Shirt 4').boundingBox()
    await page.mouse.move(box.x, box.y)
    for (let i = 0; i < 40 && !await choice('Shirt 299').isVisible(); i++) { await page.mouse.wheel(0, 2500); await page.waitForTimeout(60) }
    await choice('Shirt 299').click(); await app.settle()
    assert.equal(await app.on('Top'), 'Shirt 299')
  },

  async 'an empty closet leads to Add Item'({open}) {
    const app = await start(open, [])
    await app.text('Nothing to mix yet').waitFor()
    await app.text('Add Clothes').click()
    await app.page.getByText('Add Item', {exact: true}).waitFor()
  },
})
