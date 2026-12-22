(() => {
  const $ = id => document.getElementById(id)
  const version = '2026-12-20'
  const key = '@dormdrobe/terms'
  function notify(message, action) {
    const box = $('notice')
    box.hidden = false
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
  if (accepted()) enter()
  else {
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
    notify('Storage problem. Changes may be lost. Export a backup now and check available space.'))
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
  const error = () => notify('Offline setup or update failed. Reconnect and reload to retry.')
  function offer(worker) {
    notify('New version ready. Finish editing before reloading.', () => {
      sw.addEventListener('controllerchange', () => location.reload(), {once:true})
      worker.postMessage('activate')
    })
  }
  window.addEventListener('dormdrobe:update', async () => {
    try {
      const reg = await sw.getRegistration()
      await reg.update()
      if (reg.waiting) offer(reg.waiting)
      else notify(reg.installing ? 'Downloading the update…' : 'DormDrobe is up to date.')
    } catch { error() }
  })
  if (sw && !location.port.startsWith('8081')) {
    sw.register('/sw.js').then(reg => {
      if (reg.waiting) offer(reg.waiting)
      function watch() {
        const worker = reg.installing
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && sw.controller) offer(worker)
          if (worker.state === 'redundant' && !reg.active) error()
        })
      }
      watch()
      reg.addEventListener('updatefound', watch)
    }).catch(error)
  }
})()