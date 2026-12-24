// Shared unbranded demo closet: opens the real app build in a throwaway profile, January clock.
import {chromium} from 'playwright-core'
import {backupOf, db, drive} from '../../tests/helpers.mjs'
import {serve} from '../../tests/server.mjs'
const D = 'batangas_dorm', H = 'calamba_home', B = 'in_transit_bag'
const closet = [['1a','White Tee #1',D],['3b','Dark Wash Jeans',H],['2c','Light Blue Tee',B],['out_seed_2','Rust Bomber Jacket',D],['1c','White Tee #3',H],['3d','Black Jeans',B],
 ['foot_seed_4','Black Ankle Boots',D],['top_seed_3','Green Polo',H],['7_acc_bag','Red Backpack',B],['3a','Mid Wash Jeans',D],['top_seed_2','Coral Polo',D],['out_seed_3','Denim Jacket',D],
 ['6b','Navy Zip Jacket',B],['5c','Black Buckle Boots',D],['acc_seed_2','White Cap',D,'worn'],['1b','White Tee #2',D,'worn'],['1d','White Tee #4',D,'in_laundry'],['3e','Light Wash Jeans',D,'in_laundry'],
 ['out_seed_1','Tan Blazer',H],['bot_seed_1','Straight Jeans',H],['4a_und','Black Boxer Briefs',D],['4b_und','Gray Boxer Briefs',D],['4d_und','Navy Boxer Briefs',D,'in_laundry'],['4e_und','White Socks',D],['4f_und','Black Socks',H]]
export async function demo(options = {}) {
  const server = await serve(), browser = await chromium.launch({channel: 'msedge'})
  const context = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 3, reducedMotion: 'reduce', ...options})
  const page = await context.newPage(), app = drive(page, server.origin)
  await page.clock.install({time: new Date('2027-01-22T07:30:00+08:00')})
  await app.start()
  const by = Object.fromEntries((await db.items(page)).map(i => [i.id, i]))
  const items = closet.map(([id, name, location, status = 'clean']) => ({...by[id], id: 'demo-' + id, name, location, status, brand: null, notes: '', wearCount: status === 'worn' ? 1 : 0, lastWornAt: status === 'clean' ? null : '2027-01-20T08:00:00Z'}))
  const o = (id, name, s, tags) => ({id, name, tags, createdAt: '2027-01-10T00:00:00Z', lastWornAt: null, ...Object.fromEntries(Object.entries(s).map(([k, v]) => [k, 'demo-' + v]))})
  await app.restore(backupOf(items, {locationNames: {batangas_dorm: 'Batangas Dorm', calamba_home: 'Home', in_transit_bag: 'Transit Bag'}, savedOutfits: [
    o('d1', 'Monday Uniform', {topId: '1a', bottomId: '3a', shoesId: 'foot_seed_4'}, ['uniform', 'campus']),
    o('d2', 'Friday Commute', {topId: 'top_seed_2', bottomId: '3a', shoesId: '5c', outerwearId: 'out_seed_3'}, ['commute', 'weekend'])]}))
  await page.getByRole('status').waitFor({state: 'hidden', timeout: 12000}).catch(() => {})
  return {app, page, context, close: async () => { await context.close(); await browser.close(); await server.close() }}
}
