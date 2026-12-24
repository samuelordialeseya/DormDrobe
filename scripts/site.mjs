import {readFileSync as read, writeFileSync as write, readdirSync as list} from 'node:fs'
import {relative} from 'node:path'
import {createHash} from 'node:crypto'
import {pages} from './pages.mjs'

const {SUPPORT_EMAIL:email, SITE_URL:url} = process.env
if (email && !/^[\w.+-]+@[\w.-]+\.[a-z]+$/i.test(email)) throw Error('Invalid SUPPORT_EMAIL')
if (url && (!url.startsWith('https://') || new URL(url).origin !== url)) throw Error('SITE_URL must be an HTTPS origin without a trailing slash')
if (!url || !email) {
  if (process.env.RELEASE === '1') throw Error('Set SUPPORT_EMAIL and SITE_URL for release')
  console.warn('Preview only. Configure support email and site origin before publishing.')
}
const contact = email ? `<a href="mailto:${email}">${email}</a>` : 'support address pending publication'
const pkg = JSON.parse(read('package.json'))
if (JSON.parse(read('app.json')).expo.version !== pkg.version) throw Error('app.json and package.json have different versions')
// The date people accept on the welcome screen is the one printed on the policies.
const effective = new Date(read('public/site.js','utf8').match(/const version = '(\d{4}-\d\d-\d\d)'/)[1])
  .toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})
const content = pages(contact, pkg.version)
const escape = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const notices = new Map()
for (const [dir, info] of Object.entries(JSON.parse(read('package-lock.json')).packages)) {
  if (!dir || info.dev) continue
  const name = dir.split('node_modules/').pop()+' '+info.version
  let files
  try { files = list(dir) } catch { continue }
  const license = files.find(f=>/^licen[sc]e(\.(md|txt))?$/i.test(f))
  notices.set(name, license ? read(dir+'/'+license,'utf8') : info.license || 'See upstream package')
}
content.licenses = ['Open-Source Licenses', [
  ['DormDrobe', // Its fixed line breaks look ragged on phones
  '<pre>'+escape(read('LICENSE','utf8').replaceAll('\r','').replace(/([^\n])\n(?!\n)/g,'$1 ').trim())+'</pre>'],
  ['Sample clothes photos', 'The photos of the sample clothes are from <a href="https://unsplash.com/license">Unsplash</a> and <a href="https://www.pexels.com/license/">Pexels</a>, with their backgrounds removed. Brands shown in them belong to their owners and have no connection to DormDrobe.'],
  ['Installed dependencies', [...notices].sort().map(([name,text])=>
    `<details><summary>${escape(name)}</summary><pre>${escape(text)}</pre></details>`).join('')]
]]
const nav = current => Object.entries(content).filter(([slug])=>slug!==current)
  .map(([slug,[title]])=>`<a href="/${slug}">${title}</a>`).join('')
const metadata = (title, route) => `<meta property="og:title" content="${title}">
<meta property="og:description" content="A private wardrobe planner for home, dorm and the commute between them.">
<meta property="og:type" content="website">
<meta property="og:image" content="${url||''}/preview.png">
${url ? '<link rel="canonical" href="'+url+route+'">' : '<meta name="robots" content="noindex">'}`
for (const [slug,[title,sections]] of Object.entries(content)) {
  write('dist/'+slug+'.html',`<!doctype html><html lang="en"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} | DormDrobe</title>${metadata(title,'/'+slug)}
  <link rel="stylesheet" href="/site.css"><link rel="icon" href="/icons/icon-192.png"></head>
  <body class="guide"><main><article>
  <header><img src="/icons/icon-192.png" width="44" height="44" alt=""><a href="/">Back to DormDrobe</a></header>
  <h1>${title}</h1>${['privacy','terms'].includes(slug)?'<small>Effective '+effective+'</small>':''}
  <section>${sections.map(([h,p])=>`<h2${h==='Report a problem'?' id="contact"':''}>${h}</h2>${p.startsWith('<')?p:'<p>'+p+'</p>'}`).join('\n')}</section>
  <nav aria-label="More help">${nav(slug)}</nav></article></main></body></html>`)
}
write('dist/index.html',read('dist/index.html','utf8').replace('</head>',metadata('DormDrobe','/')+'</head>'))
write('dist/robots.txt',url?'User-agent: *\nAllow: /\nSitemap: '+url+'/sitemap.xml':'User-agent: *\nDisallow: /')
if (url) write('dist/sitemap.xml','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
  ['',...Object.keys(content)].map(n=>'<url><loc>'+url+'/'+n+'</loc></url>').join('')+'</urlset>')
const hash = createHash('sha256')
const shell = []
for (const entry of list('dist',{recursive:true,withFileTypes:true})) {
  if (!entry.isFile()) continue
  const file = entry.parentPath+'/'+entry.name
  const key = relative('dist',file).replaceAll('\\','/')
  hash.update(key).update(read(file))
  if (!/^(sw\.js|robots\.txt|sitemap\.xml|preview\.png)$/.test(key))
    shell.push('/'+key.replace(/^index\.html$/,'').replace(/\.html$/,''))
}
write('dist/sw.js', read('public/sw.js','utf8').replace('__REVISION__',hash.digest('hex').slice(0,16))
  .replace('/* SHELL */ []',JSON.stringify(shell)))