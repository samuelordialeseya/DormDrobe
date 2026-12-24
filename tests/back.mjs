// Back closes what is open, then goes Home, then leaves. Unfinished work asks first.
import assert from 'node:assert/strict'
import {backupOf, db, run} from './helpers.mjs'

/** Starts the app with a page before it, so leaving by mistake shows up. */
async function start({open, server}) {
  const app = await open()
  await app.page.goto(server.origin + '/about')
  await app.start()
  const {page} = app
  return Object.assign(app, {
    async back() { await page.goBack(); await page.waitForTimeout(450) },
    /** History entries the app has added and not used up. */
    entries: () => page.evaluate(() => history.state?.dormdrobeLayers ?? 0),
    async on(tab, entries = tab === 'Home' ? 0 : 1) {
      await page.waitForTimeout(350)
      assert.equal(new URL(page.url()).pathname, '/', 'left the app')
      assert.equal(await page.getByRole('tab', {selected: true}).filter({hasText: /^(Home|Closet|Outfits|Settings)$/}).innerText(), tab)
      // Sheets slide out first, which takes longer on a busy machine.
      await page.waitForFunction(n => (history.state?.dormdrobeLayers ?? 0) === n, entries, {timeout: 3000})
        .catch(async () => assert.equal(await app.entries(), entries, 'history entries'))
    },
    async left() {
      await app.back()
      assert.equal(new URL(page.url()).pathname, '/about')
    },
    shows: (label, times = 1) => page.getByText(label, {exact: true}).filter({visible: true}).nth(times - 1).waitFor(),
    gone: label => page.getByText(label, {exact: true}).filter({visible: true}).first().waitFor({state: 'hidden'}),
    button: name => page.getByRole('button', {name, exact: true}).filter({visible: true}).last(),
  })
}
const garment = async app => {
  await app.tab('Closet')
  await app.page.getByText('White Uniqlo Tee #1').first().click()
  await app.page.getByRole('dialog').waitFor()
  await app.page.waitForTimeout(350)
}
const nameField = app => app.page.getByPlaceholder(/Airism/)

await run('back', {
  async 'tabs go back to Home, then out'(tools) {
    const app = await start(tools)
    for (const tab of ['Closet', 'Outfits', 'Settings', 'Home', 'Settings']) await app.tab(tab)
    await app.on('Settings')
    await app.back(); await app.on('Home')
    await app.left()
  },

  async 'a garment closes, however it is closed'(tools) {
    const app = await start(tools)
    await garment(app)
    assert.equal(await app.entries(), 2)
    await app.back()
    assert.equal(await app.page.getByRole('dialog').count(), 0)
    await app.on('Closet')
    for (const close of [() => app.button('Close').click(), () => app.page.keyboard.press('Escape')]) {
      await garment(app); await close(); await app.on('Closet')
    }
    await app.back(); await app.on('Home')
    await app.left()
  },

  async 'unsaved garment changes ask, and Back again keeps them'(tools) {
    const app = await start(tools)
    await garment(app)
    await app.page.getByRole('dialog').getByRole('button', {name: 'Worn', exact: true}).click()
    await app.back(); await app.shows('Unsaved changes')
    await app.back(); await app.gone('Unsaved changes')
    await app.page.getByRole('button', {name: 'Worn', exact: true, pressed: true}).waitFor()
    await app.back()
    await app.answer('Discard Changes')
    await app.on('Closet')
  },

  async 'Add Item asks only when something was entered'(tools) {
    const app = await start(tools)
    const add = async () => { await app.page.getByLabel('Add clothing').click(); await app.page.waitForTimeout(350) }
    await app.tab('Closet')
    await add(); await app.back(); await app.on('Closet')
    await add(); await app.button('Close').click(); await app.on('Closet')
    await add(); await nameField(app).fill('Draft')
    await app.button('Close').click(); await app.shows('Discard this item?')
    await app.answer('Keep Editing')
    assert.equal(await nameField(app).inputValue(), 'Draft')
    await app.back(); await app.shows('Discard this item?')
    await app.back(); await app.gone('Discard this item?')
    assert.equal(await nameField(app).inputValue(), 'Draft')
    await app.back(); await app.answer('Discard'); await app.on('Closet')
    await add(); assert.equal(await nameField(app).inputValue(), '')
    // Saving doesn't ask.
    await nameField(app).fill('Kept'); await app.text('Save to Wardrobe').click(); await app.on('Closet')
    await app.back(); await app.on('Home')
    await app.left()
  },

  async 'editing a garment asks only after a change'(tools) {
    const app = await start(tools)
    const edit = async () => { await garment(app); await app.page.getByRole('button', {name: 'Edit', exact: true}).last().click(); await app.shows('Edit Piece'); await app.page.waitForTimeout(400) }
    await edit(); await app.back(); await app.on('Closet')
    await edit(); await nameField(app).fill('Renamed')
    await app.back(); await app.shows('Discard your changes?')
    await app.answer('Discard'); await app.on('Closet')
    assert.equal(await app.page.getByText('Renamed').count(), 0)
  },

  async 'Pack Bag asks once clothes are ticked'(tools) {
    const app = await start(tools)
    const pack = async () => { await app.page.getByLabel('Pack bag').click(); await app.page.waitForTimeout(350) }
    await app.tab('Closet')
    await pack(); await app.back(); await app.on('Closet')
    await pack(); await app.page.getByText(/^Select all/).click()
    await app.back(); await app.shows('Stop packing?')
    await app.answer('Keep Packing')
    await app.page.getByText(/^Put \d+ items/).waitFor()
    await app.text('Cancel').click(); await app.answer('Discard'); await app.on('Closet')
    // Packing itself doesn't ask.
    await pack(); await app.page.getByText(/^Select all/).click(); await app.page.getByText(/^Put \d+ items/).click()
    await app.on('Closet')
  },

  async 'Guided Fit goes back one step at a time'(tools) {
    const app = await start(tools)
    await app.tab('Outfits'); await app.text('Guided Fit').click(); await app.page.waitForTimeout(1500)
    const title = () => app.page.getByText(/^(What will you wear today\?|Which .* will you wear\?|Here is your outfit today\.)$/).innerText()
    const next = async () => { await app.page.getByText(/^(Continue|Review Outfit)$/).last().click(); await app.page.waitForTimeout(1500) }
    const seen = [await title()]
    while (!seen.at(-1).startsWith('Here')) { await next(); seen.push(await title()) }
    assert.equal(await app.entries(), seen.length + 1)
    for (const step of seen.slice(0, -1).reverse()) { await app.back(); assert.equal(await title(), step) }
    await app.back(); await app.on('Outfits') // nothing picked, so no question
    await app.text('Guided Fit').click(); await app.page.waitForTimeout(1500); await next()
    await app.page.getByText('Black Crew Tee').filter({visible: true}).last().click()
    await app.button('Close').click(); await app.shows('Discard this outfit?')
    await app.answer('Keep Picking')
    await app.back(); assert.equal(await title(), seen[0])
    await app.back(); await app.shows('Discard this outfit?')
    await app.answer('Discard'); await app.on('Outfits')
  },

  async 'dialogs and Fit Gen close'(tools) {
    const app = await start(tools)
    await app.tab('Settings'); await app.text('Delete All Local Data').click(); await app.shows('Delete All Local Data?')
    await app.back(); await app.gone('Delete All Local Data?'); await app.on('Settings')
    await app.tab('Outfits'); await app.text('Fit Gen').click(); await app.text('Save').click(); await app.shows('Save to Lookbook')
    await app.back(); await app.gone('Save to Lookbook'); await app.on('Outfits', 2)
    await app.back(); await app.shows('Guided Fit'); await app.on('Outfits')
  },

  async 'Settings closes a sheet or question first, and cancelling a restore changes nothing'(tools) {
    const app = await start(tools)
    await app.tab('Settings')
    for (const row of ['Dorm', 'Pieces']) {
      await app.text(row).click(); await app.page.getByRole('dialog').waitFor(); await app.page.waitForTimeout(350)
      await app.back(); assert.equal(await app.page.getByRole('dialog').count(), 0, row); await app.on('Settings')
    }
    for (const close of [app.back, () => app.page.keyboard.press('Escape'), () => app.text('Cancel').click()]) {
      await app.pickBackup(backupOf([])); await app.page.waitForTimeout(600); await close(); await app.on('Settings')
      assert.equal(await app.page.getByRole('alertdialog').count(), 0)
    }
    assert.equal((await db.items(app.page)).length, 51)
    await app.back(); await app.on('Home')
    await app.left()
  },

  async 'a double tap never answers a question'(tools) {
    const app = await start(tools)
    const {page} = app
    await app.tab('Settings')
    for (const [width, height] of [[390, 844], [430, 932], [320, 568]]) {
      await page.setViewportSize({width, height})
      for (const row of ['Clear Wardrobe', 'Delete All Local Data', 'Load Sample Wardrobe']) {
        await page.mouse.move(width / 2, height / 2); await page.mouse.wheel(0, 5000); await page.waitForTimeout(150)
        const box = await app.text(row).boundingBox()
        for (const gap of [0, 200]) {
          // The question opens with a button where the finger already is.
          await page.mouse.click(width / 2, box.y + box.height / 2); await page.waitForTimeout(gap)
          await page.mouse.click(width / 2, box.y + box.height / 2); await page.waitForTimeout(600)
          assert.equal(await page.getByRole('alertdialog').count(), 1, `${row} at ${width}x${height}, ${(await db.items(page)).length} pieces left`)
          await app.text('Cancel').click(); await page.waitForTimeout(150)
        }
      }
    }
    assert.equal((await db.items(page)).length, 51)
  },

  async 'the keyboard goes on where it was after a question'(tools) {
    const app = await start(tools)
    await app.text('Add Clothes').click(); await nameField(app).fill('Half a shirt')
    await app.page.keyboard.press('Escape')
    await app.button('Keep Editing').waitFor(); await app.page.waitForTimeout(600)
    await app.button('Keep Editing').click(); await app.page.waitForTimeout(300)
    assert.ok(await nameField(app).evaluate(e => e === document.activeElement))
  },

  async 'deleting everything starts over cleanly'(tools) {
    const app = await start(tools)
    await app.tab('Settings'); await app.text('Delete All Local Data').click(); await app.answer('Delete All')
    await app.page.locator('#start').waitFor()
    assert.equal(await app.entries(), 0)
    await app.left()
  },

  async 'a reload leaves no dead steps behind'(tools) {
    const app = await start(tools)
    await garment(app)
    await app.reload(); await app.on('Closet')
    await app.back(); await app.on('Home')
    await app.left()
  },

  async 'real devices never see a drawn phone'(tools) {
    const app = await start(tools)
    for (const [width, height] of [[844, 390], [768, 1024], [1366, 900]]) {
      await app.page.setViewportSize({width, height}); await app.page.waitForTimeout(200)
      assert.equal(await app.page.getByText('9:41').count(), 0)
      assert.ok(await app.page.getByRole('tab', {name: 'Home'}).isVisible())
    }
  },
})
