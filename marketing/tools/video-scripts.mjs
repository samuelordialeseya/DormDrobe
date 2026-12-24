// What happens in each launch video: the closet it starts with, what gets tapped, and the words on screen. Times are seconds.
export const FPS = 30
const D = 'batangas_dorm', H = 'calamba_home', B = 'in_transit_bag'
const small = {width: 360, height: 620}
const tab = (page, name) => page.getByRole('tab', {name}).first()
const last = (page, text) => page.getByText(text, {exact: true}).last()

export const videos = {
  packing: {
    view: small, cover: 0,
    hook: ['Nasa <i class="dorm">dorm</i> ba', 'o nasa <i class="home">bahay</i><span class="q">?</span>'],
    closet: [['1a', D], ['3b', H], ['top_seed_2', D], ['3a', D], ['1c', H], ['2c', D], ['3d', D], ['out_seed_2', D], ['foot_seed_4', D], ['top_seed_3', H], ['4a_und', D], ['4d_und', D], ['5c', D],
      ['out_seed_3', H], ['acc_seed_2', D], ['bot_seed_1', H], ['4f_und', H], ['1b', D, 'worn'], ['3e', D, 'in_laundry']],
    ready: async ({app, page}) => { await app.tab('Closet'); await page.getByText('Show all places').click() },
    taps: [
      {at: 3.4, on: p => p.getByLabel('Pack bag')},
      {at: 6.3, on: p => last(p, '3-Day Weekend')},
      {at: 9.6, on: p => p.getByText(/^Put \d+ items? in/)},
      {at: 12.7, on: p => p.getByText('Home', {exact: true}).filter({visible: true}).first()},
      {at: 15.6, on: p => p.getByText(/^Unpack to/)},
      {at: 17.2, on: p => tab(p, /^All/)},
    ],
    captions: [[2.5, 'Uuwi ka na?<br>Buksan ang Pack Bag.'], [5.2, 'I-tap ang 3-Day Weekend.<br>May set ka na.'], [8.6, 'Ilagay lahat<br>sa <i class="bag">bag</i>.'], [11.7, 'Pagdating,<br>piliin ang <i class="home">Home</i>.'], [14.6, 'Unpack.<br>Lipat na lahat.']],
    appEnds: 19.2, ends: 22.6,
  },
  laundry: {
    view: small, cover: 5.5,
    hook: ['Malinis pa', 'ba ’to?'],
    closet: [['1b', D, 'worn'], ['top_seed_2', D, 'worn'], ['3a', D, 'worn'], ['1d', D, 'in_laundry'], ['3e', D, 'in_laundry'], ['1a', D], ['2c', D], ['3d', D], ['out_seed_2', D], ['foot_seed_4', D], ['acc_seed_2', D], ['3b', H], ['1c', H]],
    ready: ({app}) => app.tab('Closet'),
    taps: [
      {at: 3.6, on: p => tab(p, /^Laundry/)},
      {at: 7.2, on: p => p.getByText(/^Worn → Laundry/)},
      {at: 10.8, on: p => p.getByText(/^Wash all/)},
      {at: 13.4, on: p => tab(p, /^Clean/)},
    ],
    captions: [[2.5, 'Nasuot na?<br>Worn ang tawag diyan.'], [6.2, 'Isang tap,<br>In Laundry na.'], [9.6, 'Pagkatapos maglaba,<br>i-tap ang Wash all.'], [12.8, 'Clean na ulit<br>ang buong listahan.']],
    appEnds: 16.2, ends: 19.6,
  },
  outfits: {
    view: {width: 390, height: 740}, seed: 7, cover: 8,
    // A saved outfit with a worn piece, so the Lookbook has one that isn't ready
    outfits: [{id: 'd1', name: 'Monday Uniform', tags: ['Uniform'], topId: 'demo-1b', bottomId: 'demo-3d', shoesId: 'demo-foot_seed_4', createdAt: '2027-01-10T00:00:00Z', lastWornAt: null}],
    hook: ['7 a.m. ang class,', '6:40 ka nagising.'],
    closet: [['1a', D], ['3a', D], ['foot_seed_4', D], ['top_seed_2', D], ['out_seed_2', D], ['2c', D], ['3d', D], ['5c', D], ['out_seed_3', D], ['3e', D], ['top_seed_3', D], ['bot_seed_1', H], ['1b', D, 'worn'], ['3b', H], ['1c', H]],
    ready: ({app}) => app.tab('Outfits'),
    taps: [
      {at: 3.4, on: p => last(p, 'Fit Gen')},
      {at: 6.2, on: p => last(p, 'Roll')},
      {at: 8.8, on: p => last(p, 'Roll')},
      {at: 11.2, on: p => last(p, 'Save')},
      {at: 13.0, on: p => p.getByText('Save Outfit')},
      {at: 14.8, on: p => p.getByText(/^Lookbook/).first()},
    ],
    captions: [[2.5, 'Sa Outfits,<br>buksan ang Fit Gen.'], [5.2, 'Random na outfit mula<br>sa malilinis mong damit.'], [8.2, 'Ayaw mo?<br>Roll ulit.'], [10.6, 'Bagay sa ’yo?<br>I-save mo.'], [14.2, 'Sa Lookbook, kita mo<br>kung ready na ito.']],
    appEnds: 18, ends: 21.4,
  },
}
