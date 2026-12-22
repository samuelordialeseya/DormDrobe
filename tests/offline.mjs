// Installing, updating and opening without a connection.
import assert from 'node:assert/strict'
import {cp, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {backupOf, db, item, run} from './helpers.mjs'

const current = process.env.DIST_DIR || 'dist'
const scratch = await mkdtemp(join(tmpdir(), 'dormdrobe-'))

/** The current build with a new revision, like the next deploy. */
async function nextRelease(name) {
  const dir = join(scratch, name)
  await cp(current, dir, {recursive: true})
  const sw = await readFile(join(dir, 'sw.js'), 'utf8')
  await writeFile(join(dir, 'sw.js'), sw.replace(/dormdrobe-\w+/, 'dormdrobe-' + name))
  return dir
}
const ready = page => page.waitForFunction(() => navigator.serviceWorker.controller)
const caches = page => page.evaluate(() => window.caches.keys())
const mine = {clothing: [item('1', 'My shirt')]}

try {
  await Promise.all([run('offline', {
    async 'every page opens offline, with and without a trailing slash'({open, context, server}) {
      const app = await (await open()).seed(mine)
      await ready(app.page)
      await context.setOffline(true)
      for (const path of ['/privacy', '/terms', '/support', '/about', '/licenses', '/support/', '/?source=pwa', '/index.html']) {
        await app.page.goto(server.origin + path)
        await app.page.locator('article h1:visible, [role=tab]').first().waitFor()
      }
      const other = await open()
      await other.start()
      assert.deepEqual((await db.items(other.page)).map(i => i.name), ['My shirt'])
    },

    async 'a page still loading when offline setup finishes works offline too'({open, context, server}) {
      const app = await open()
      await app.page.goto(server.origin)
      const release = server.holdPages()
      const reloaded = app.page.reload()
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker')
      while (!await worker.evaluate(() => self.registration.active?.state === 'activated')) await new Promise(done => setTimeout(done, 50))
      release()
      await reloaded
      await ready(app.page)
    },

    async 'an unknown address offline still offers a way back'({open, context, server}) {
      const app = await (await open()).start()
      await ready(app.page)
      await context.setOffline(true)
      await app.page.goto(server.origin + '/no-such-page')
      await app.page.getByRole('tab', {name: 'Home'}).waitFor()
    },

    async 'an update waits for the user and keeps the wardrobe'({open, server}) {
      const app = await (await open()).seed(mine)
      await ready(app.page)
      const before = await caches(app.page)
      const next = await nextRelease('next')
      await app.tab('Settings')
      server.use(next)
      await app.text('Check for Updates').click()
      await app.page.getByText(/New version ready/).waitFor()
      await app.text('Later').click()
      await app.reload()
      assert.ok((await caches(app.page)).includes(before[0]), 'still on the first release')
      await app.page.getByText(/New version ready/).waitFor()
      await Promise.all([app.page.waitForEvent('load'), app.text('Update now').click()])
      await app.page.getByRole('tab', {name: 'Home'}).waitFor()
      assert.deepEqual(await caches(app.page), ['dormdrobe-next'])
      assert.deepEqual((await db.items(app.page)).map(i => i.name), ['My shirt'])
      server.use(current)
    },
  }, {parallel: 1}),

  run('offline', {
    async 'a failed download keeps the working version'({open, server, context}) {
      const app = await (await open()).seed(mine)
      await ready(app.page)
      const broken = await nextRelease('broken')
      await rm(join(broken, 'icons/icon-512.png'))
      await app.tab('Settings')
      server.use(broken)
      await app.text('Check for Updates').click()
      await app.page.getByText(/update failed|could not be downloaded/i).waitFor()
      await context.setOffline(true)
      await app.reload()
      assert.deepEqual((await db.items(app.page)).map(i => i.name), ['My shirt'])
      server.use(current)
    },

    async 'the original release upgrades with its wardrobe and then works offline'({open, server, context, allowOutside}) {
      const {ORIGINAL_DIST} = process.env
      if (!ORIGINAL_DIST) return console.log('     skipped: set ORIGINAL_DIST to a build of commit 6d00c3a')
      server.use(ORIGINAL_DIST, false) // it was hosted without security headers
      const app = await open()
      allowOutside() // its sample photos came from other sites
      await context.route(/pngimg|unsplash/, route => route.abort())
      await app.page.goto(server.origin)
      await app.page.getByRole('tab', {name: 'Home'}).waitFor()
      await app.page.waitForFunction(() => navigator.serviceWorker.controller)
      await db.put(app.page, mine)
      server.use(current)
      await app.start()
      await app.page.getByText(/New version ready/).waitFor()
      await Promise.all([app.page.waitForEvent('load'), app.text('Update now').click()])
      await app.page.getByRole('tab', {name: 'Home'}).waitFor()
      assert.equal((await caches(app.page)).includes('dormdrobe-v1'), false)
      await context.setOffline(true)
      await app.reload()
      assert.deepEqual((await db.items(app.page)).map(i => i.name), ['My shirt'])
    },
  }, {parallel: 1})])
} finally {
  await rm(scratch, {recursive: true, force: true})
}
