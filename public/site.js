(() => {
  const $ = id => document.getElementById(id)
  const version = '2026-12-20'
  const key = '@dormdrobe/terms'
  function notify(message, action, kind = '') {
    const box = $('notice')
    box.hidden = false
    box.dataset.kind = kind
    box.replaceChildren(message, document.createElement('br'))
    function button(label, click) {
      const el = document.createElement('button')
      el.textContent = label
      el.onclick = click
      box.append(el)
    }
    if (action) button('Update now', action)
    button(action ? 'Later' : 'Dismiss', () => { box.hidden = true })
  }
  function enter() {
    $('welcome').hidden = true
    $('app').hidden = false
    window.dispatchEvent(new Event('dormdrobe:start'))
  }
  function accepted() {
    try { return JSON.parse(localStorage.getItem(key))?.version === version }
    catch { return false }
  }
  // Social apps open links in a browser of their own, which may not share its storage with
  // Safari or Chrome. A closet started there can seem lost later, so ask before the first piece.
  // People who already started one there go straight to it.
  function suggestBrowser() {
    const agent = navigator.userAgent
    if (!/\bFB(AN|AV|_IAB)\/|\bInstagram\b|musical_ly|\btrill_|Bytedance|TikTok/i.test(agent)) return
    const browser = /iPhone|iPad|iPod/.test(agent) ? 'Safari' : /Android/.test(agent) ? 'Chrome' : 'Safari or Chrome'
    for (const el of document.querySelectorAll('[data-browser]')) el.textContent = browser
    const address = $('address'), next = `Paste it in ${browser}.`
    address.value = location.origin
    $('copied').textContent = `Then paste it in ${browser}. You can also look for “Open in browser” in this app’s menu.`
    $('copy').onclick = async () => {
      let done = true
      try { await navigator.clipboard.writeText(address.value) }
      catch {
        address.focus()
        address.setSelectionRange(0, address.value.length)
        try { done = document.execCommand('copy') } catch { done = false }
      }
      $('copied').textContent = done ? 'Link copied. ' + next : `Copying is blocked here. Press and hold the address to copy it. ${next}`
    }
    $('welcome').classList.add('elsewhere')
    $('elsewhere').hidden = false
    $('start').textContent = 'Continue Here Anyway'
  }
  if (accepted()) enter()
  else {
    suggestBrowser()
    $('boot-splash').style.display = 'none'
    $('welcome').hidden = false
    $('start').onclick = () => {
      try { localStorage.setItem(key, JSON.stringify({version, date:new Date().toISOString()})) }
      catch { notify('Browser storage is restricted. Export your wardrobe before leaving.') }
      enter()
    }
  }
  window.addEventListener('storage', e => {
    if (e.key === key && !e.newValue) location.reload()
  })
  window.addEventListener('dormdrobe:storage', () =>
    notify('Storage problem. Changes may be lost. Export a backup now and check available space.', null, 'storage'))
  window.addEventListener('dormdrobe:storage-ok', () => {
    if ($('notice').dataset.kind === 'storage') $('notice').hidden = true
  })
  window.addEventListener('dormdrobe:fallback', () =>
    notify('Limited storage. Previous data may be unavailable. Export before leaving and reopen with browser storage enabled.'))
  window.addEventListener('dormdrobe:load-error', () => {
    // Never substitute samples for unreadable records and let edits overwrite them.
    $('root').hidden = true
    $('notice').hidden = true
    const retry = document.createElement('button')
    retry.textContent = 'Retry'
    retry.onclick = () => location.reload()
    const message = document.createElement('article')
    message.append('Your wardrobe could not be opened. Check browser storage access and try again. Avoid clearing site data.', retry)
    $('welcome').replaceChildren(message)
    $('welcome').hidden = false
  })
  const sw = navigator.serviceWorker
  const error = () => notify(sw?.controller
    ? 'The update could not be downloaded. You can keep using this version and try again later.'
    : 'Offline setup failed. Reconnect and reload to retry.')
  let asked = false // the user pressed Check for Updates and is waiting for an answer
  function offer(worker) {
    asked = false
    notify('New version ready. Finish editing before reloading.', () => {
      sw.addEventListener('controllerchange', () => location.reload(), {once:true})
      worker.postMessage('activate')
    })
  }
  window.addEventListener('dormdrobe:update', async () => {
    if (!sw) return notify('This browser cannot install updates for offline use. Reload to get the latest version.')
    asked = true
    try {
      const reg = await sw.getRegistration()
      await reg.update()
      if (reg.waiting) offer(reg.waiting)
      else if (reg.installing) notify('Downloading the update…')
      else { asked = false; notify('DormDrobe is up to date.') }
    } catch { error() }
  })
  if (sw && !location.port.startsWith('8081')) {
    sw.register('/sw.js').then(reg => {
      // The worker can't take over a page that was still downloading when it started.
      if (!sw.controller) reg.active?.postMessage('claim')
      if (reg.waiting) offer(reg.waiting)
      function watch() {
        const worker = reg.installing
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && sw.controller) offer(worker)
          // Stay quiet about background checks: the working version is unaffected.
          if (worker.state === 'redundant' && (asked || !reg.active)) error()
        })
      }
      watch()
      reg.addEventListener('updatefound', watch)
    }).catch(error)
  }
})()