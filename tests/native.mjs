// Replays what browsers can't show of the phone version. Expo Go decides who gets a touch in its
// own way, so this uses React Native's real touch code and the app's real Sheet; only drawing,
// animation timing and native scrolling are stood in for. Also passes a photo to and from the
// hidden page that removes backgrounds (tests/cutout.mjs runs that page itself).
import assert from 'node:assert/strict'
import Module, {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'

const root = process.cwd(), require = createRequire(join(root, 'package.json'))
const babel = require('@babel/core'), React = require('react')
globalThis.__DEV__ = true
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const file = name => join(root, 'node_modules/react-native', name)
const compile = (module, filename) => module._compile(babel.transformSync(readFileSync(filename, 'utf8'), {
  filename, babelrc: false, configFile: false, presets: [[require.resolve('babel-preset-expo'), {reanimated: false, worklets: false}]],
  caller: {name: 'metro', bundler: 'metro', platform: 'ios', engine: 'hermes'},
}).code, filename)
Module._extensions['.ts'] = Module._extensions['.tsx'] = compile
const plainJs = Module._extensions['.js']
Module._extensions['.js'] = (module, filename) => (/react-native[\\/]Libraries[\\/]Interaction/.test(filename) ? compile : plainJs)(module, filename)

// The names React Native gives its touch events
const both = name => ({phasedRegistrationNames: {bubbled: `on${name}`, captured: `on${name}Capture`}})
const viewConfig = {uiViewClassName: 'RCTView', validAttributes: {}, directEventTypes: {}, bubblingEventTypes: {
  topTouchStart: both('TouchStart'), topTouchMove: both('TouchMove'), topTouchEnd: both('TouchEnd'), topTouchCancel: both('TouchCancel'),
}}
let send
const handles = new Map()
const fabricUIManager = new Proxy({
  createNode: (tag, name, surface, props, handle) => { if (props?.testID) handles.set(props.testID, handle); return {tag} },
  registerEventHandler: handler => { send = handler },
  createChildSet: () => [],
}, {get: (target, key) => target[key] ?? (String(key).startsWith('clone') ? node => ({...node}) : () => {})})
const privateInterface = new Proxy({
  fabricUIManager,
  ReactNativeViewConfigRegistry: {customBubblingEventTypes: viewConfig.bubblingEventTypes, customDirectEventTypes: {}, get: () => viewConfig},
  ReactNativeFeatureFlags: new Proxy({}, {get: () => () => false}),
  RawEventEmitter: {emit() {}}, ReactFiberErrorDialog: {showErrorDialog: () => true},
  createAttributePayload: props => props, diffAttributePayloads: (before, after) => after,
  createPublicInstance: () => ({}), createPublicTextInstance: () => ({}), createPublicRootInstance: () => ({}),
  deepFreezeAndThrowOnMutationInDev: value => value,
}, {get: (target, key) => target[key] ?? (() => {})})

const View = ({children, ...props}) => React.createElement('RCTView', props, children)
let y = 0 // how far the sheet sits below its place
class Value { constructor(v) { this.v = v } setValue(v) { this.v = v } interpolate() { return this } }
const animation = start => ({start: done => { start(); done?.({finished: true}) }})
const ReactNative = {
  View, Text: () => null, KeyboardAvoidingView: View, TouchableWithoutFeedback: ({children}) => children,
  ScrollView: ({onScroll, children}) => { ReactNative.scroll = to => onScroll?.({nativeEvent: {contentOffset: {y: to}}}); return React.createElement(View, null, children) },
  // As in Libraries/Modal/Modal.js, checked below
  Modal: ({children}) => React.createElement(View, {onStartShouldSetResponder: () => true}, children),
  Platform: {OS: 'ios', select: options => options.ios ?? options.default},
  StyleSheet: {create: styles => styles, absoluteFill: {}},
  Image: View, Easing: {bezier: () => 0, out: () => 0}, useWindowDimensions: () => ({width: 390, height: 844}),
  Animated: {
    Value, View: ({style, ...props}) => { for (const s of [style].flat(3)) if (s?.transform) ReactNative.at = s.transform[0].translateY; return React.createElement(View, props) },
    timing: (value, {toValue}) => animation(() => value.setValue(toValue)),
    spring: (value, {toValue}) => animation(() => value.setValue(toValue)), multiply: () => new Value(1),
    parallel: list => animation(() => list.forEach(one => one.start())),
  },
  get PanResponder() { return require(file('Libraries/Interaction/PanResponder.js')).default },
}
const none = () => {}
/** Stands in for the hidden page: keeps what it is told, and answers through `onMessage`. */
const web = {told: [], WebView: props => {
  React.useImperativeHandle(props.ref, () => ({injectJavaScript: script => { web.told.push(script) }}))
  web.props = props
  return null
}}
const files = {cacheDirectory: 'file:///cache/', EncodingType: {Base64: 'base64'}, written: {}, downloaded: [],
  readAsStringAsync: async () => files.photo, downloadAsync: async from => { files.downloaded.push(from) },
  writeAsStringAsync: async (name, text) => { files.written[name] = text },
}
const taps = []
const standIns = {
  expo: {requireOptionalNativeModule: name => name === 'ExpoHaptics' ? {impactAsync: async style => { taps.push(style) }} : null},
  'react-native-webview': web, 'expo-file-system/legacy': files, '../utils/cutoutPage': {default: 'page'},
  'react-native': ReactNative,
  'react-native/setup-env': {}, 'react-native/react-private-interface': privateInterface,
  'react-native-safe-area-context': {useSafeAreaInsets: () => ({top: 47, bottom: 34})},
  '../utils/backLayers': {BackLevel: {}, useBackLayer: none}, '../utils/keyboard': {default: () => ({covered: 0})},
  '../utils/useReducedMotion': {prefersReducedMotion: () => false}, '../utils/haptics': {default: {medium: none}},
  '../utils/tabs': {useTaskOpen: none}, '../utils/useSettled': {default: () => () => true},
  './AppShell': {SHEET_MAX_WIDTH: 480}, './PressableScale': {default: View},
  './AppIcons': Object.fromEntries(['X', 'CategoryIcon', 'Check', 'ChevronRight', 'Edit3', 'LocationIcon', 'Luggage', 'Shirt', 'Waves'].map(name => [name, View])),
  // Around the quick look; the wardrobe itself isn't needed to pull it
  'expo-blur': {BlurView: View}, './ClothingCard': {resolveColor: none}, './GarmentDetailSheet': {formatRelativeTime: none},
  './RewearPromptModal': {useRewearPrompt: () => ({})}, './IntimatesMockupBadge': {default: View}, './StatusBadge': {default: View}, './Tap': {default: View},
  '../context/WardrobeContext': {useWardrobe: () => ({getLocationLabel: none})},
  '../theme/theme': {Colors: {}, FontSize: {}, Radii: {}, Spacing: {}},
}
const load = Module._load
Module._load = function (request, ...rest) {
  if (!Object.hasOwn(standIns, request)) return load.call(this, request, ...rest)
  return Object.assign(standIns[request], {__esModule: true})
}

const Fabric = require(file('Libraries/Renderer/implementations/ReactFabric-dev.js'))
const {default: Sheet, SheetScrollView} = require(join(root, 'src/components/Sheet.tsx'))
const h = React.createElement
let surface = 1, clock = 1000

async function open({page = false, stays = false} = {}) {
  handles.clear()
  const seen = {closed: 0, pressed: 0}
  const button = {testID: 'button', onStartShouldSetResponder: () => true, onResponderRelease: () => { seen.pressed++ }}
  await React.act(async () => {
    Fabric.render(h(Sheet, {
      visible: true, page, label: 'Test', onClose: () => { seen.closed++; return !stays },
      header: h(View, {testID: 'title'}),
      children: h(SheetScrollView, null, h(View, {testID: 'blank'}), h(View, button)),
    }), surface += 10, null, true)
  })
  return {seen, drag}
}
/** Moves a finger through these spots, a frame apart, and says how far the sheet had moved. */
const drag = async (on, spots, between = none) => {
  const touch = (type, [x, y]) => {
    const one = {identifier: 0, target: 1, pageX: x, pageY: y, locationX: x, locationY: y, timestamp: clock += 16}
    send(handles.get(on), type, {...one, touches: type === 'topTouchEnd' ? [] : [one], changedTouches: [one]})
  }
  let moved = 0
  await React.act(async () => {
    touch('topTouchStart', spots[0])
    for (const [i, spot] of spots.slice(1).entries()) { between(i); touch('topTouchMove', spot); moved = Math.max(moved, ReactNative.at.v) }
    touch('topTouchEnd', spots.at(-1))
  })
  return moved
}
const down = by => Array.from({length: 11}, (_, i) => [200, 300 + by * i / 10])

const tests = {
  async "React Native's Modal still takes touches as they land"() {
    assert.match(readFileSync(file('Libraries/Modal/Modal.js'), 'utf8'), /_shouldSetResponder\(\): boolean \{\s*return true/)
  },
  ...Object.fromEntries([false, true].flatMap(page => ['title', 'blank', 'button'].map(on => [
    `a finger on the ${on === 'blank' ? 'content' : on} pulls ${page ? 'a full sheet' : 'a sheet'} down`, async () => {
      const {seen, drag} = await open({page})
      assert.ok(await drag(on, down(220)) > 150, 'the sheet follows the finger')
      assert.deepEqual(seen, {closed: 1, pressed: 0})
    }]))),
  async 'a small pull goes back, and a tap still presses'() {
    const {seen, drag} = await open()
    assert.ok(await drag('title', [...down(40), [200, 340], [200, 340], [200, 340], [200, 340]]) > 20)
    assert.equal(ReactNative.at.v, 0)
    await drag('button', [[200, 300]])
    assert.deepEqual(seen, {closed: 0, pressed: 1})
  },
  async 'a sheet that stays open goes back up'() {
    const {seen, drag} = await open({stays: true})
    assert.ok(await drag('title', down(220)) > 150)
    assert.equal(seen.closed, 1, 'it asked')
    assert.equal(ReactNative.at.v, 0)
  },
  async 'swiping up or sideways leaves the sheet alone'() {
    const {seen, drag} = await open()
    assert.equal(await drag('blank', down(-200)), 0)
    assert.equal(await drag('blank', down(0).map(([x, y], i) => [x + i * 20, y + i])), 0)
    assert.equal(seen.closed, 0)
  },
  async 'content that is scrolled down scrolls first, even past its top'() {
    const {seen, drag} = await open()
    ReactNative.scroll(120)
    assert.equal(await drag('blank', down(300), i => ReactNative.scroll(Math.max(0, 120 - i * 30))), 0)
    assert.equal(seen.closed, 0)
    assert.ok(await drag('blank', down(220)) > 150, 'the next pull moves the sheet')
    assert.equal(seen.closed, 1)
  },
}

const {default: GarmentPeek} = require(join(root, 'src/components/GarmentPeek.tsx'))
tests['a finger on the picture or beside the words pulls the quick look down'] = async () => {
  const piece = {id: '1', name: 'Shirt', category: 'tops', color: 'White', notes: '', status: 'clean', location: 'batangas_dorm'}
  for (const [by, closes] of [[40, 0], [220, 1]]) for (const on of ['peek-picture', 'peek-info']) {
    let closed = 0, show
    handles.clear()
    await React.act(async () => {
      Fabric.render(h(GarmentPeek, {ref: open => { show = open }}), surface += 10, null, true)
    })
    await React.act(async () => show({item: piece, card: {}, from: {x: 0, y: 0, width: 358, height: 92, hide: hidden => { if (!hidden) closed = 1 }}}))
    // Slow at the end, so only the distance counts
    await drag(on, [...down(by), ...Array(4).fill([200, 300 + by])])
    assert.equal(closed, closes, `${on}, ${by}px`)
  }
}

tests['holding plays one light tap, and nothing else on a phone makes it buzz'] = async () => {
  const path = join(root, 'src/utils/haptics.ts'), {haptics} = require(path)
  for (const name of Object.keys(haptics)) if (name !== 'hold') haptics[name]()
  assert.deepEqual(taps, [])
  haptics.hold(); assert.deepEqual(taps, ['medium'])
  assert.ok(!/Vibration\b.*from 'react-native'/.test(readFileSync(path, 'utf8')), 'the ringing buzz stays out')
}

const {default: CutoutHost} = require(join(root, 'src/components/CutoutHost.native.tsx'))
const {removeImageBackground} = require(join(root, 'src/utils/backgroundRemoval.native.ts'))
const host = async () => {
  web.told = []; files.written = {}; files.photo = 'abc/'.repeat(300000)
  await React.act(async () => { Fabric.render(h(CutoutHost), surface += 10, null, true) })
}
/** Runs what the page was told, the way the page would. */
const heard = () => {
  let photo = ''
  const cuts = []
  for (const script of web.told) new Function('addPiece', 'cut', script)(piece => { photo += piece }, (id, strength) => cuts.push({id, strength, photo}))
  return cuts
}
const reply = message => web.props.onMessage({nativeEvent: {data: JSON.stringify(message)}})
const settle = () => new Promise(done => setTimeout(done, 20))
Object.assign(tests, {
  async 'removing a background waits for the hidden page, then sends the whole photo'() {
    await host()
    const result = removeImageBackground('file:///photos/a.png', 'strong')
    await settle()
    assert.equal(web.told.length, 0, 'the page is still loading')
    web.props.onLoadEnd()
    const [{id, strength, photo}] = heard()
    assert.equal(strength, 'strong')
    assert.ok(photo === 'data:image/png;base64,' + files.photo, 'the photo arrives whole')
    assert.ok(web.told.length > 2, 'in pieces')
    reply({id, png: 'data:image/png;base64,CUT'})
    assert.equal(files.written[await result], 'CUT')
  },
  async 'a sample photo from the internet is downloaded first'() {
    await host(); web.props.onLoadEnd()
    const result = removeImageBackground('https://example.com/shirt?w=600', 'normal')
    await settle()
    assert.deepEqual(files.downloaded, ['https://example.com/shirt?w=600'])
    reply({id: heard()[0].id, png: 'data:image/png;base64,CUT'})
    await result
  },
  async 'no garment, or a page the phone closed, ends the wait, and the next try works'() {
    await host(); web.props.onLoadEnd()
    const none = assert.rejects(removeImageBackground('file:///a.jpg', 'normal'), /Nothing stands out/)
    await settle()
    reply({id: heard()[0].id, error: 'Nothing stands out'})
    await none
    const closed = assert.rejects(removeImageBackground('file:///a.jpg', 'normal'), /closed/)
    await settle()
    await React.act(async () => web.props.onContentProcessDidTerminate())
    await closed
    web.told = []
    const again = removeImageBackground('file:///a.jpg', 'normal')
    await settle()
    assert.equal(web.told.length, 0, 'the new page is still loading')
    web.props.onLoadEnd()
    reply({id: heard()[0].id, png: 'data:image/png;base64,CUT'})
    await again
  },
})
let failed = 0
for (const [name, test] of Object.entries(tests)) {
  try { await test(); console.log(`PASS native: ${name}`) } catch (error) { failed++; console.log(`FAIL native: ${name}\n     ${String(error.stack).split('\n').slice(0, 6).join('\n     ')}`) }
}
process.exit(failed ? 1 : 0)
