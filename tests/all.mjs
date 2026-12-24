// Runs every browser test file against the current build in dist/, a few at a time:
// with everything at once, a busy machine makes tests time out.
// `npm test` builds first. Extra arguments pick files, e.g. `node tests/all.mjs data`.
import {spawn} from 'node:child_process'
import {serve} from './server.mjs'

const files = {smoke: 'scripts/smoke.mjs', data: 'tests/data.mjs', photos: 'tests/photos.mjs', offline: 'tests/offline.mjs', back: 'tests/back.mjs', social: 'tests/social.mjs', sheets: 'tests/sheets.mjs', native: 'tests/native.mjs', cutout: 'tests/cutout.mjs', peek: 'tests/peek.mjs', fitgen: 'tests/fitgen.mjs', screens: 'tests/screens.mjs'}
const wanted = process.argv.slice(2)
const server = await serve()
const run = names => Promise.all(names
  .filter(name => !wanted.length || wanted.includes(name))
  .map(name => files[name])
  .map(file => new Promise(done => {
    const child = spawn(process.execPath, [file], {env: {...process.env, TEST_ORIGIN: server.origin}})
    let output = ''
    child.stdout.on('data', d => { output += d })
    child.stderr.on('data', d => { output += d })
    child.on('close', code => { console.log(output.trim()); done(code) })
  })))
const results = []
for (const group of [['smoke', 'data', 'photos'], ['offline', 'back', 'sheets', 'social'], ['native', 'cutout', 'peek'], ['fitgen', 'screens']]) results.push(...await run(group))
await server.close()
process.exit(results.some(Boolean) ? 1 : 0)
