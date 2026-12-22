// Runs every browser test file side by side against the current build in dist/.
// `npm test` builds first. Extra arguments pick files, e.g. `node tests/all.mjs data`.
import {spawn} from 'node:child_process'
import {serve} from './server.mjs'

const files = {smoke: 'scripts/smoke.mjs', data: 'tests/data.mjs', offline: 'tests/offline.mjs'}
const wanted = process.argv.slice(2)
const server = await serve()
const results = await Promise.all(Object.entries(files)
  .filter(([name]) => !wanted.length || wanted.includes(name))
  .map(([, file]) => new Promise(done => {
    const child = spawn(process.execPath, [file], {env: {...process.env, TEST_ORIGIN: server.origin}})
    let output = ''
    child.stdout.on('data', d => { output += d })
    child.stderr.on('data', d => { output += d })
    child.on('close', code => { console.log(output.trim()); done(code) })
  })))
await server.close()
process.exit(results.some(Boolean) ? 1 : 0)
