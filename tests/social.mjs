// Links opened inside social apps: DormDrobe suggests Safari or Chrome before a closet is started there.
import axe from 'axe-core'
import {drive, run} from './helpers.mjs'

const webkit = 'AppleWebKit/605.1.15 (KHTML, like Gecko)', blink = 'AppleWebKit/537.36 (KHTML, like Gecko)'
const iphone = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) ${webkit}`
const android = `Mozilla/5.0 (Linux; Android 15; SM-A556E Build/AP3A.240905.015; wv) ${blink} Version/4.0 Chrome/137.0.7151.61 Mobile Safari/537.36`
const social = {
  'Messenger on iPhone': [`${iphone} Mobile/15E148 [FBAN/MessengerForiOS;FBAV/510.0.0.34;FBBV/1;FBDV/iPhone15,2;FBSN/iOS;FBSV/18.5]`, 'Safari'],
  'Messenger on Android': [`${android} [FB_IAB/Orca-Android;FBAV/510.0.0.20.109;]`, 'Chrome'],
  'Facebook on iPhone': [`${iphone} Mobile/15E148 [FBAN/FBIOS;FBAV/515.0.0.39;FBBV/1;FBDV/iPhone15,2]`, 'Safari'],
  'Facebook on Android': [`${android} [FB_IAB/FB4A;FBAV/515.0.0.41.109;IABMV/1;]`, 'Chrome'],
  'Instagram on iPhone': [`${iphone} Mobile/22F76 Instagram 382.0.0.31.84 (iPhone15,2; iOS 18_5; en_PH; en; scale=3.00)`, 'Safari'],
  'Instagram on Android': [`${android} Instagram 382.0.0.49.84 Android (35/15; 450dpi; 1080x2340; samsung; SM-A556E)`, 'Chrome'],
  'TikTok on iPhone': [`${iphone} Mobile/15E148 musical_ly_39.8.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/PH BytedanceWebview/d8a21c6`, 'Safari'],
  'TikTok on Android': [`${android} trill_390803 JsSdk/1.0 NetType/WIFI AppName/trill app_version/39.8.3 BytedanceWebview/d8a21c6`, 'Chrome'],
}
const usual = {
  'Safari on iPhone': `${iphone} Version/18.5 Mobile/15E148 Safari/604.1`,
  'Chrome on iPhone': `${iphone} CriOS/137.0.7151.51 Mobile/15E148 Safari/604.1`,
  'installed on iPhone': `${iphone} Mobile/15E148`,
  'Chrome and installed on Android': `Mozilla/5.0 (Linux; Android 10; K) ${blink} Chrome/137.0.0.0 Mobile Safari/537.36`,
  'Samsung Internet': `Mozilla/5.0 (Linux; Android 10; K) ${blink} SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36`,
  'Edge on Windows': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${blink} Chrome/137.0.0.0 Safari/537.36 Edg/137.0.0.0`,
  'Safari on Mac': `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${webkit} Version/18.5 Safari/605.1.15`,
}

/** Opens the welcome screen as another browser, with storage of its own. */
async function as({context, server}, userAgent, check, options = {}) {
  const own = await context.browser().newContext({viewport: {width: 390, height: 844}, userAgent, ...options})
  try {
    const page = await own.newPage(), outside = []
    page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(server.origin)) outside.push(r.url()) })
    if (options.before) await page.addInitScript(options.before)
    await page.goto(server.origin)
    await page.locator('#start').waitFor()
    await check(page, own)
    if (outside.length) throw Error('Contacted another server: ' + outside[0])
  } finally { await own.close() }
}
const same = (actual, expected, what) => { if (actual !== expected) throw Error(`${what}: expected "${expected}", got "${actual}"`) }
const status = async (page, text) => page.locator('#copied').filter({hasText: text}).waitFor()

await run('social', {
  'every social app suggests the right browser': async t => {
    for (const [name, [agent, browser]] of Object.entries(social)) await as(t, agent, async page => {
      same(await page.locator('#elsewhere h2').innerText(), `Open this in ${browser} first`, name)
      same(await page.locator('#start').innerText(), 'Continue Here Anyway', name)
      same(await page.locator('#address').inputValue(), t.server.origin, name)
    })
  },
  'usual browsers and the installed app never see it': async t => {
    for (const [name, agent] of Object.entries(usual)) await as(t, agent, async page => {
      same(await page.locator('#elsewhere').isVisible(), false, name)
      same(await page.locator('#welcome ul').isVisible(), true, name)
      same(await page.locator('#start').innerText(), 'Get Started', name)
    })
  },
  'Copy Link copies the address': t => as(t, social['Instagram on Android'][0], async (page, own) => {
    const before = await page.locator('#copy').boundingBox()
    await page.locator('#copy').click()
    await status(page, 'Link copied. Paste it in Chrome.')
    same((await page.locator('#copy').boundingBox()).y, before.y, 'Button position after copying')
    await own.grantPermissions(['clipboard-read'])
    same(await page.evaluate(() => navigator.clipboard.readText()), t.server.origin, 'Clipboard')
  }),
  'copying the older way works when the clipboard is refused': t => as(t, social['Messenger on iPhone'][0], async page => {
    await page.locator('#copy').click()
    await status(page, 'Link copied. Paste it in Safari.')
    same(await page.evaluate(() => window.copied), t.server.origin, 'Copied text')
  }, {before: () => {
    navigator.clipboard.writeText = () => Promise.reject(Error('refused'))
    document.addEventListener('copy', () => { window.copied = document.activeElement.value.slice(document.activeElement.selectionStart, document.activeElement.selectionEnd) })
  }}),
  'when nothing can copy, the address is selected to copy by hand': t => as(t, social['TikTok on iPhone'][0], async page => {
    await page.locator('#copy').click()
    await status(page, 'Press and hold the address')
    same(await page.locator('#address').evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd)), t.server.origin, 'Selected')
  }, {before: () => {
    Object.defineProperty(navigator, 'clipboard', {value: undefined})
    document.execCommand = () => false
  }}),
  'a closet already started there opens as usual and can be exported': t => as(t, social['Messenger on Android'][0], async page => {
    await page.locator('#start').click()
    await page.getByRole('tab', {name: 'Home'}).waitFor()
    await page.reload()
    await page.getByRole('tab', {name: 'Home'}).waitFor()
    same(await page.locator('#welcome').isVisible(), false, 'Welcome after reopening')
    const {items} = JSON.parse(await drive(page, t.server.origin).exported())
    if (!items.length) throw Error('The backup is empty')
  }),
  'readable and reachable on a small phone': t => as(t, social['Facebook on iPhone'][0], async page => {
    await page.evaluate(axe.source)
    const {violations} = await page.evaluate(() => axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']}))
    if (violations.length) throw Error(violations.map(v => `${v.id}: ${v.nodes[0].html}`).join('\n'))
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.querySelector('#welcome').scrollWidth > innerWidth)) throw Error('Scrolls sideways')
    for (const id of ['#copy', '#start']) {
      await page.locator(id).scrollIntoViewIfNeeded()
      if ((await page.locator(id).boundingBox()).height < 44) throw Error(id + ' is too small to tap')
    }
  }, {viewport: {width: 320, height: 568}}),
})
