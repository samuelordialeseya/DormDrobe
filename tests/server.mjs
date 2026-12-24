// Serves a build the way Firebase Hosting does (headers and clean URLs come from
// firebase.json), on a free port, so test files can run side by side.
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname, join, normalize, sep} from 'node:path'

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.txt': 'text/plain',
  '.xml': 'application/xml', '.webmanifest': 'application/manifest+json',
}

export async function serve(dir = process.env.DIST_DIR || 'dist') {
  const {hosting} = JSON.parse(await readFile('firebase.json', 'utf8'))
  const matches = (rule, path) => rule.regex
    ? new RegExp(rule.regex).test(path)
    : path.startsWith(rule.source.replace(/\*\*$/, ''))
  const state = {dir, headers: true, pages: null}
  const server = createServer(async (req, res) => {
    if (req.headers['sec-fetch-dest'] === 'document') await state.pages
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    for (const rule of hosting.headers) {
      if (state.headers && matches(rule, path)) for (const h of rule.headers) res.setHeader(h.key, h.value)
    }
    const root = normalize(state.dir)
    for (const name of path.endsWith('/') ? [path + 'index.html'] : [path, path + '.html']) {
      const file = normalize(join(root, name))
      if (!file.startsWith(root + sep)) break
      try {
        const body = await readFile(file)
        res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream')
        return res.end(body)
      } catch { /* try the next candidate */ }
    }
    res.statusCode = 404
    res.end('Not found')
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    /** Swap in another build, to test updates between two releases. */
    use(next, headers = true) { Object.assign(state, {dir: next, headers}) },
    /** Holds back pages, but not files, until the returned function is called. */
    holdPages() {
      let release
      state.pages = new Promise(done => { release = done })
      return release
    },
    close: () => new Promise(done => { server.closeAllConnections(); server.close(done) }),
  }
}
