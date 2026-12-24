// Removes backgrounds from sample clothes laid on made-up backdrops, where the right outline is
// known. Runs the page phones use (src/utils/cutoutPage.ts), then the same thing in Add Item.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {page as makePage, target} from '../scripts/cutout.mjs'
import {db, item, run} from './helpers.mjs'

const samples = ['1c', '3a', '5b', '6a', 'bot_seed_4', 'acc_seed_2']
const webp = name => 'data:image/webp;base64,' + readFileSync(`public/samples/${name}.webp`, 'base64')
const generated = readFileSync(target, 'utf8').replace(/\r\n/g, '\n')
const html = JSON.parse(generated.slice(generated.indexOf('"'), generated.lastIndexOf('"') + 1))

/** Opens the phone page and adds `photograph`: a sample on a backdrop, with a shadow and grain. */
async function phonePage(context) {
  const page = await context.newPage()
  await page.setContent(html)
  await page.evaluate(() => {
    window.replies = []
    window.ReactNativeWebView = {postMessage: text => replies.push(JSON.parse(text))}
    window.photograph = async (src, backdrop) => {
      const size = 700, garment = new Image()
      garment.src = src
      await garment.decode()
      const sheet = () => Object.assign(document.createElement('canvas'), {width: size, height: size}).getContext('2d', {willReadFrequently: true})
      const photo = sheet(), alone = sheet()
      let seed = 7
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      const fade = photo.createLinearGradient(0, 0, size, size)
      fade.addColorStop(0, '#f4f1ea'); fade.addColorStop(1, '#a9a39a')
      photo.fillStyle = {plain: '#ece8e0', fading: fade, wood: '#b98a5a'}[backdrop]
      photo.fillRect(0, 0, size, size)
      if (backdrop === 'wood') {
        for (let i = 0; i < 220; i++) {
          photo.fillStyle = `rgba(${random() > 0.5 ? '80,45,20' : '225,180,130'},${0.05 + random() * 0.15})`
          photo.fillRect(0, random() * size, size, 1 + random() * 4)
        }
        photo.fillStyle = 'rgba(50,25,10,.55)'
        for (const y of [170, 350, 530]) photo.fillRect(0, y, size, 3)
      }
      const by = 540 / Math.max(garment.width, garment.height), w = garment.width * by, h = garment.height * by
      const at = [(size - w) / 2, (size - h) / 2, w, h]
      Object.assign(photo, {shadowColor: 'rgba(0,0,0,.38)', shadowBlur: 24, shadowOffsetX: 8, shadowOffsetY: 11})
      photo.drawImage(garment, ...at)
      alone.drawImage(garment, ...at)
      const pixels = photo.getImageData(0, 0, size, size)
      for (let i = 0; i < pixels.data.length; i++) if (i % 4 !== 3) pixels.data[i] += (random() - 0.5) * 9
      photo.putImageData(pixels, 0, 0)
      return {size, pixels, truth: alone.getImageData(0, 0, size, size).data, jpeg: photo.canvas.toDataURL('image/jpeg', 0.85)}
    }
  })
  return page
}

const tests = {
  async 'phones run the current version'() {
    assert.ok(generated === makePage(), `run "npm run cutout": ${target} is out of date`)
  },

  ...Object.fromEntries(['plain', 'fading', 'wood'].map(backdrop => [`keeps the whole garment and nothing else on a ${backdrop} backdrop`, async ({context}) => {
    const page = await phonePage(context)
    for (const name of samples) {
      const match = await page.evaluate(async ([src, backdrop]) => {
        const {size, pixels, truth} = await photograph(src, backdrop)
        if (!cutOut(pixels.data, size, size)) return 0
        let both = 0, either = 0
        for (let i = 3; i < truth.length; i += 4) {
          const got = pixels.data[i] > 127, want = truth[i] > 127
          if (got && want) both++
          if (got || want) either++
        }
        return both / either
      }, [webp(name), backdrop])
      assert.ok(match > 0.93, `${name}: ${match.toFixed(3)} of the outline matches`)
    }
  }])),

  async 'the phone page answers with a trimmed picture, or says nothing was found'({context}) {
    const page = await phonePage(context)
    const {png, corner, middle, width, error} = await page.evaluate(async src => {
      const {jpeg} = await photograph(src, 'wood')
      const reply = async id => { while (!replies.some(r => r.id === id)) await new Promise(done => setTimeout(done, 20)); return replies.find(r => r.id === id) }
      for (let at = 0; at < jpeg.length; at += 50000) addPiece(jpeg.slice(at, at + 50000))
      cut(1, 'normal')
      const {png} = await reply(1), picture = new Image()
      picture.src = png
      await picture.decode()
      const canvas = Object.assign(document.createElement('canvas'), {width: picture.width, height: picture.height}), draw = canvas.getContext('2d')
      draw.drawImage(picture, 0, 0)
      const alpha = (x, y) => draw.getImageData(x, y, 1, 1).data[3]
      const empty = Object.assign(document.createElement('canvas'), {width: 300, height: 300}), paint = empty.getContext('2d')
      paint.fillStyle = '#d8d4cc'; paint.fillRect(0, 0, 300, 300)
      addPiece(empty.toDataURL())
      cut(2, 'normal')
      return {png: png.slice(0, 22), corner: alpha(1, 1), middle: alpha(picture.width >> 1, picture.height >> 1), width: picture.width, error: (await reply(2)).error}
    }, webp('6a'))
    assert.equal(png, 'data:image/png;base64,')
    assert.deepEqual([corner, middle], [0, 255])
    assert.ok(width < 500, 'the empty space is trimmed')
    assert.match(error, /Nothing stands out/)
  },

  async 'Add Item removes a background, adjusts it and saves it'({context, open}) {
    const maker = await phonePage(context)
    const jpeg = await maker.evaluate(async src => (await photograph(src, 'wood')).jpeg, webp('6a'))
    await maker.close()
    const app = await (await open()).seed({clothing: [item('1', 'Shirt')]}), {page} = app
    await app.tab('Closet')
    await page.getByLabel('Add clothing').click()
    const pick = async (from, buffer) => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), app.text(from).click()])
      await chooser.setFiles({name: 'photo.jpg', mimeType: 'image/jpeg', buffer})
    }
    const blank = await page.evaluate(() => {
      const canvas = Object.assign(document.createElement('canvas'), {width: 300, height: 300}), draw = canvas.getContext('2d')
      draw.fillStyle = '#d8d4cc'; draw.fillRect(0, 0, 300, 300)
      return canvas.toDataURL('image/jpeg').split(',')[1]
    })
    await pick('Choose Gallery', Buffer.from(blank, 'base64'))
    await app.text('Remove Background').click()
    await page.getByText(/Couldn't find the garment/).waitFor()
    await app.text('Remove Background').waitFor() // the photo stays, and it can be tried again

    await pick('Change', Buffer.from(jpeg.split(',')[1], 'base64'))
    await page.waitForTimeout(500)
    await app.text('Remove Background').click()
    await app.text('Try Again').waitFor()
    await page.getByLabel('Remove less background').click()
    await page.waitForTimeout(200)
    await app.text('Try Again').waitFor()
    await page.getByPlaceholder(/Airism/).fill('Blue hoodie')
    await app.text('Save to Wardrobe').click()
    await page.waitForTimeout(500)
    const saved = (await db.items(page)).find(i => i.name === 'Blue hoodie')
    assert.match(saved.imageUrl, /^data:image\/png/)
    assert.equal(await page.evaluate(async src => {
      const picture = new Image(); picture.src = src; await picture.decode()
      const draw = Object.assign(document.createElement('canvas'), {width: 10, height: 10}).getContext('2d')
      draw.drawImage(picture, 0, 0)
      return draw.getImageData(1, 1, 1, 1).data[3]
    }, saved.imageUrl), 0, 'the corner is see-through')
  },
}
await run('cutout', tests, {parallel: 2})
