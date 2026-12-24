import {demo} from './demo.mjs'
// Retakes the app screens from the build in dist/. Run from the project folder: node marketing/tools/screens.mjs
const {app, page, close} = await demo(), OUT = 'marketing/assets/screens'
const step = async (n, f) => { try { await f(); await page.waitForTimeout(700); if (n !== 'unpacked') await page.getByRole('status').waitFor({state: 'hidden', timeout: 9000}).catch(() => {}); await page.screenshot({path: `${OUT}/${n}.png`}); console.log(n) } catch (e) { console.log('MISS', n, e.message.split('\n')[0]) } }
await step('home', () => app.tab('Home'))
await step('closet-places', async () => { await app.tab('Closet'); await page.getByText('Show all places').click() })
await step('closet', async () => { await page.getByText('Showing all places').click() })
await step('closet-laundry', () => page.getByRole('tab', {name: /^Laundry|^Worn/}).click())
await step('closet-bag', () => page.getByRole('tab', {name: /Bag/}).click())
await step('garment', async () => { await page.getByRole('tab', {name: /^All/}).click(); await page.getByText('White Tee #1').first().click() })
await page.keyboard.press('Escape'); await page.waitForTimeout(500)
await step('pack', () => page.getByLabel('Pack bag').click())
await step('pack-selected', () => page.getByText('3-Day Weekend', {exact: true}).last().click())
try { await app.text('Cancel').click(); await app.answer('Discard') } catch (e) { console.log('leave', e.message.split('\n')[0]) }
await step('outfits', () => app.tab('Outfits'))
await step('fit-gen', () => app.text('Fit Gen').click())
await step('lookbook', () => page.getByText(/^Lookbook/).first().click())
await step('settings', () => app.tab('Settings'))
await step('unpacked', async () => { await app.tab('Home'); await page.getByText('Unpack here').click() })
await close()
