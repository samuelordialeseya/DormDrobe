import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import axe from 'axe-core'
import {reload} from '../tests/helpers.mjs'

const base = process.env.TEST_ORIGIN || 'http://127.0.0.1:5000'
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'msedge'})
try {
  const context = await browser.newContext({viewport:{width:390,height:844}})
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  context.on('request', r => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== base) errors.push(r.url())
  })
  page.on('pageerror',e => errors.push(e.message))
  const text = label => page.getByText(label,{exact:true}).last()
  const click = label => text(label).click()
  // Questions ignore taps for their first moment
  const answer = async label => {
    await page.getByRole('alertdialog').waitFor(); await page.waitForTimeout(600)
    await page.getByRole('alertdialog').getByText(label,{exact:true}).click()
  }
  const audit = async () => {
    await page.waitForTimeout(700)
    await page.evaluate(axe.source)
    const failures = await page.evaluate(async()=> (await axe.run()).violations.map(v=>v.id))
    assert.deepEqual(failures,[])
  }
  const backup = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'),click('Export Backup')])
    return JSON.parse(await readFile(await file.path(),'utf8'))
  }
  const restore = async (data, success) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'),click('Restore from Backup')])
    await chooser.setFiles({name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))})
    await answer('Restore')
    // It closes as the result is shown. Until then, an earlier result may still be up.
    await page.getByRole('alertdialog').waitFor({state:'detached'})
    await page.getByText(success?/Restored \d+ garments?/:/Restore failed/).last().waitFor()
  }
  const response = await page.goto(base)
  assert.ok(response.headers()['content-security-policy'])
  await audit()
  await click('Get Started')
  await text('Settings').waitFor()
  await audit()
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
  await click('Closet')
  await click('Settings')
  await audit()
  const data = await backup()
  assert.equal(data.items.length,51)
  data.items[0].imageUrl='data:image/png;base64,'+(await readFile('public/icons/icon-180.png')).toString('base64')
  data.items[1].imageUrl='https://pngimg.com/uploads/tshirt/tshirt_PNG5438.png'
  data.locationNames.calamba_home='Test place'
  await restore(data,true)
  await reload(page)
  await click('Settings')
  const saved = await backup()
  assert.equal(saved.items[0].imageUrl,data.items[0].imageUrl)
  assert.match(saved.items[1].imageUrl,/^\/samples\//)
  assert.equal(saved.locationNames.calamba_home,'Test place')
  const bad = structuredClone(saved)
  bad.items[0].category='spaceship'
  await restore(bad,false)
  assert.deepEqual((await backup()).items,saved.items)
  await page.evaluate(() => {
    const open = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = open.apply(this,args)
      if (args[1] === 'readwrite') {
        IDBDatabase.prototype.transaction = open
        queueMicrotask(()=>tx.abort())
      }
      return tx
    }
  })
  await restore({...saved,items:[]},false)
  await page.locator('#notice').waitFor()
  await click('Dismiss')
  await reload(page)
  await click('Settings')
  assert.deepEqual((await backup()).items,saved.items)
  console.log('PASS transaction abort preserved previous wardrobe')
  console.log('PASS export, restore, photo preservation, legacy sample migration and invalid import')
  await click('Clear Wardrobe')
  await answer('Yes, Clear All')
  const cleared = await backup()
  assert.deepEqual(cleared.items,[])
  assert.equal(cleared.locationNames.calamba_home,'Test place')
  await restore(saved,true)
  await click('Delete All Local Data')
  await answer('Delete All')
  await text('Get Started').waitFor()
  assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('@dormdrobe/'))),[])
  await click('Get Started')
  await click('Settings')
  const empty = await backup()
  assert.deepEqual([...empty.items,...empty.savedOutfits,...empty.wearHistory],[])
  assert.notEqual(empty.locationNames.calamba_home,'Test place')
  console.log('PASS clear, complete deletion and fresh start')
  await context.setOffline(true)
  for (const slug of ['privacy','support','terms','about','licenses']) {
    await page.goto(base+'/'+slug)
    await page.locator('article h1').waitFor()
    await audit()
  }
  await page.goto(base)
  await text('Settings').waitFor()
  assert.deepEqual(errors,[])
  console.log('PASS offline app, static routes, accessibility checks and network isolation')
} finally {
  await browser.close()
}