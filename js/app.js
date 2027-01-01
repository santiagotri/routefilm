'use strict'
const $ = (id) => document.getElementById(id)
const { make, parse, stop, validate, modes, prefs, monthName, dimensions } = RFProject
const { makePlan, draw, getFlag, fmt } = RFVideo
const storageKey = 'routefilm.v1'
const icon = (n, s = 18) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${RF.icons[n]}</svg>`
const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m],
  )
const flag = (iso) => `<img class="flag" width="24" height="18" src="${getFlag(iso).src}" alt="">`
const t = (k) => RFText[k][+(p.lang === 'es')]
const cn = (s) => Places.country(s.iso, p.lang)
const name = (m) => t(m.toLowerCase())
const symbol = (m) => ({ Boat: 'ship', Train: 'train-front', Car: 'car', Plane: 'plane' })[m]
const selected = (a, b) => (a === b ? ' selected' : '')
const option = (k, v, b) => `<option value="${esc(k)}"${selected(k, b)}>${esc(v)}</option>`
const tip = (s) => ` title="${esc(s)}" aria-label="${esc(s)}"`
const btn = (act, ic, label, style = '', attr = '') =>
  `<button type="button" data-act="${act}" class="${style}" ${attr}>${ic ? icon(ic) : ''}${esc(label)}</button>`
const ib = (act, ic, label, style = '', attr = '') =>
  btn(act, ic, '', 'ib ' + style, tip(label) + ' ' + attr)
const ms = (v, short = false) =>
  Array.from({ length: 12 }, (_, i) =>
    option(i + 1, monthName(i + 1, p.lang, short ? 'short' : 'long').replace('.', ''), v),
  ).join('')
const vehicleOptions = (v) => modes.map((m) => option(m, name(m), v)).join('')
const downloadName = () =>
  p.title
    .replace(/[^-\p{L}\p{N}_ ]/gu, '')
    .trim()
    .replace(/ +/g, '-') || 'Routefilm'
const pad = (n) => String(n).padStart(2, '0')
const clock = (n) => pad(Math.floor(n / 60)) + ':' + pad(Math.floor(n % 60))
const seconds = (n) =>
  n.toLocaleString(p.lang === 'es' ? 'es-CO' : 'en-US', { maximumFractionDigits: 2 }) + ' s'
let p
try {
  p = validate(JSON.parse(localStorage.getItem(storageKey)))
} catch {}
let needsAudio = p?.music === 'custom'
if (needsAudio) p.music = 'off'
if (!p) p = make(navigator.language.startsWith('es') ? 'es' : 'en', true)
let tiles = [],
  tileJob
let plan,
  globe,
  time,
  playing = false,
  still = true,
  frame,
  startTime,
  lastIndex = -1,
  muted = false,
  toastTimer
let musicFile,
  ac,
  soundNode,
  gain,
  soundKey = '',
  buffer,
  soundToken = 0,
  exportJob,
  saveURL
let previous = [],
  future = []
const ctx = $('screen').getContext('2d', { alpha: false })
const dialog = $('modal')
function toast(msg) {
  $('toast').textContent = msg
  $('toast').classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3600)
}
function durationLabel() {
  return clock(p.duration) + (p.duration % 1 ? String(Math.round((p.duration % 1) * 10) / 10).slice(1) : '')
}
// Keep the focused field and the next pointer target mounted during blur.
function editField(key, value) {
  if (p[key] === value) return
  pause()
  record()
  const progress = time / p.duration
  p[key] = value
  plan = makePlan(p, tiles)
  time = progress * p.duration
  if (still) time = plan.legs[0]?.mid || 0
  document.title = p.title + ' · Routefilm'
  $('totalTime').textContent = durationLabel()
  $('timeline').max = p.duration
  $('markers').innerHTML = plan.legs
    .map((l) => `<i style="left:${(100 * l.start) / p.duration}%"></i>`)
    .join('')
  document.querySelector('[data-act=undo]').disabled = false
  document.querySelector('[data-act=redo]').disabled = true
  remember()
  paint()
}
function remember() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(p))
  } catch {}
}
function record() {
  previous.push({ p: structuredClone(p), musicFile, time, still })
  if (previous.length > 40) previous.shift()
  future = []
}
function change(fn, focus = 'keep') {
  pause()
  const ratio = time / p.duration
  record()
  fn()
  remember()
  refresh(focus, ratio)
}
function undo(redo) {
  const [a, b] = redo ? [future, previous] : [previous, future]
  if (!a.length) return
  pause()
  b.push({ p, musicFile, time, still })
  ;({ p, musicFile, time, still } = a.pop())
  remember()
  refresh()
}
function refresh(focus = 'keep', progress = time / p.duration) {
  document.documentElement.lang = p.lang
  document.title = p.title + ' · Routefilm'
  plan = makePlan(p, tiles)
  if (focus === 'poster' || time === undefined) still = true
  if (typeof focus === 'number') {
    still = false
    time = plan.legs[focus]?.mid ?? (plan.legs.at(-1)?.end || 0)
  } else if (still) time = plan.legs[0]?.mid || 0
  else time = Math.min(p.duration, (progress || 0) * p.duration)
  const y = $('rows')?.scrollTop || 0
  const s = $('settings').scrollTop
  const [w, h] = dimensions(p.ratio, 540)
  if (ctx.canvas.width !== w || ctx.canvas.height !== h) {
    ctx.canvas.width = w
    ctx.canvas.height = h
  }
  $('screen').setAttribute('aria-label', t('preview'))
  $('bar').innerHTML = `
 <h1 class="brand"><svg viewBox="0 0 36 36" width="32" height="32" fill="none" aria-hidden="true"><circle cx="18" cy="18" r="15" fill="#0967eb"/><path d="M2.5 24C-1 20 12 9 24.5 7s11.5 3 5.5 8" stroke="white" stroke-width="1.6"/><path d="m8 20 18.5-9-8.7 17L16 21z" fill="white"/></svg>Routefilm</h1>
 <div class="projectButtons"><button data-act="project" class="project" aria-label="${t('project')}">${icon('folder-open', 17)}<span>${t('project')}</span>${icon('chevron-down', 14)}</button><span class="sep"></span>
 <input id="title" maxlength="60" value="${esc(p.title)}" ${tip(t('title'))} style="width:${Math.min(235, Math.max(78, p.title.length * 8 + 22))}px">
 ${ib('undo', 'undo-2', t('undo'), '', previous.length ? '' : 'disabled')}${ib('redo', 'redo-2', t('redo'), '', future.length ? '' : 'disabled')}</div>
 <div class="right">${ib('guide', 'circle-help', t('guide'))}<label class="lang" ${tip(t('language'))}>${icon('globe', 16)}${p.lang.toUpperCase()}<select id="language" aria-label="${t('language')}">${option('en', 'English', p.lang)}${option('es', 'Español', p.lang)}</select></label>
 ${btn('export', 'download', t('export'), 'primary', plan.legs.length && globe ? '' : 'disabled')}</div>`
  $('tabs').innerHTML = [
    ['route', 'route', 'route'],
    ['preview', 'film', 'preview'],
    ['settings', 'settings-2', 'general'],
  ]
    .map(([panel, ic, key]) => btn('tab', ic, t(key), '', `data-tab="${panel}"`))
    .join('')
  $('itinerary').innerHTML =
    `<div class="row routeHeading"><h2>${t('route')}</h2>${btn('paste', 'list-plus', t('paste'), 'quiet')}</div>
 <div id="rows">${p.stops.map(rowHTML).join('') || `<p>${t('blank')}</p>`}</div>
 <div class="add">${btn('add', 'plus', t('add'), 'outline')}</div>
 <div class="summary">${icon('route', 16)}${p.stops.length} ${t(p.stops.length === 1 ? 'stop' : 'stops')}<span>·</span>${plan.countries.length} ${t(plan.countries.length === 1 ? 'country' : 'countries')}<span>·</span>${fmt(plan.total, p.lang)} km</div>`
  $('rows').scrollTop = y
  $('stageHeader').innerHTML =
    `<div class="row"><h2>${t('preview')}</h2>${!plan.legs.length ? `<span class="empty">${t('empty')}</span>` : ''}
 <div class="stageTools">${globe && !globe.hardware ? `<small>${t('fallback')}</small>` : ''}${ib('expand', $('app').classList.contains('full') ? 'minimize-2' : 'maximize-2', t($('app').classList.contains('full') ? 'shrink' : 'expand'))}</div></div>`
  $('player').innerHTML =
    `<div id="now"></div><div class="seek"><div id="rail"></div><input id="timeline" type="range" min="0" max="${p.duration}" value="${time}" step=".001" aria-label="${t('position')}">
 <div id="markers">${plan.legs.map((l) => `<i style="left:${(100 * l.start) / p.duration}%"></i>`).join('')}</div></div>
 <div class="controls"><span class="time"><b id="elapsed"></b> / <span id="totalTime">${durationLabel()}</span></span>
 <div class="transport">${ib('prev', 'skip-back', t('prev'))}${ib('play', 'play', t('play'), 'play')}${ib('next', 'skip-forward', t('next'))}</div>
 ${ib('mute', muted || p.music === 'off' ? 'volume-x' : 'volume-2', t(muted ? 'unmute' : 'mute'), '', p.music === 'off' ? 'disabled' : '')}</div>`
  if (!plan.legs.length) for (const el of $('player').querySelectorAll('button,input')) el.disabled = true
  $('settings').innerHTML = `
 <h2>${t('settings')}</h2>
 <fieldset><legend>${t('format')}</legend><div class="ratios">${['9:16', '16:9', '1:1'].map((r, i) => btn('ratio', ['rectangle-vertical', 'rectangle-horizontal', 'square'][i], r, '', `title="${t(['orientation', 'wide', 'square'][i])}" data-ratio="${r}" aria-pressed="${p.ratio === r}"`)).join('')}</div></fieldset>
 <div class="row"><label for="duration">${t('duration')}</label><div class="unit"><input id="duration" type="number" min="3" max="180" step="0.1" value="${p.duration}"><span>s</span></div></div>
 <div class="row"><label for="year">${t('year')}</label><input id="year" type="number" min="1" max="9999" value="${p.year}"></div>
 <hr><h3>${t('captions')}</h3>
 ${prefs.map((k) => `<label class="row toggle">${t(k)}<input type="checkbox" data-setting="${k}" ${p[k] ? 'checked' : ''}></label>`).join('')}
 <hr><h3>${t('audio')}</h3>
 <div class="track">${icon('music-2', 17)}<select id="music" aria-label="${t('audio')}">${option('horizon', 'Horizon', p.music)}${option('off', t('off'), p.music)}${option('custom', p.music === 'custom' ? musicFile?.name : t('custom'), p.music)}</select>${icon('chevron-down', 15)}</div>
 ${p.music === 'custom' ? btn('audio', 'upload', t('upload'), 'plain') + `<p class="hint">${t('customNote')}</p>` : ''}
 <div class="credit">${globe?.hardware ? btn('detail', 'map', t(tiles.length ? 'removeDetail' : 'detail')) : ''}<button data-act="guide">${icon('info', 14)}${t('credits')}</button></div>`
  $('settings').scrollTop = s
  lastIndex = -1
  fit()
  paint()
  // Imported flags may still be decoding when the first paused frame is drawn.
  const pending = plan.countries.map(getFlag).filter((im) => !im.complete || !im.naturalWidth)
  if (pending.length)
    Promise.allSettled(pending.map((im) => im.decode())).then(() => {
      if (!playing) paint()
    })
  if (typeof focus === 'number') scrollToStop(focus)
}
function rowHTML(s, i) {
  const leg = plan.legs[i]
  return `<div class="stop" id="stop${i}" data-index="${i}">
 <div class="stopMain">
 <button class="number" data-act="jump" ${tip(t('preview') + ' · ' + s.name)}>${i + 1}</button>
 <button class="city" data-act="edit" ${tip(t('edit') + ' · ' + s.name)}>${flag(s.iso)}<strong>${esc(s.name)}</strong></button>
 <label class="month"><select data-month="${i}" ${tip(t('month') + ' · ' + s.name)}>${ms(s.month, true)}</select>${icon('chevron-down', 13)}</label>
 ${ib('more', 'ellipsis', t('more') + ' · ' + s.name)}</div>
 ${
   leg
     ? `<div class="leg"><label>${icon(symbol(s.mode), 16)}${name(s.mode)}${icon('chevron-down', 13)}
 <select data-mode="${i}" ${tip(t('outgoing') + ' ' + leg.b.name)}>${vehicleOptions(s.mode)}</select></label><span>${fmt(leg.distance, p.lang)} km</span></div>`
     : ''
 }
 </div>`
}
function scrollToStop(i) {
  const row = $('stop' + i),
    holder = $('rows')
  if (!row) return
  const rect = row.getBoundingClientRect(),
    box = holder.getBoundingClientRect()
  if (rect.bottom > box.bottom || rect.top < box.top)
    holder.scrollTop += rect.top - box.top - box.height * 0.35
}
function fit() {
  const w = $('stage').clientWidth,
    h = $('stage').clientHeight
  if (!h || !w) return
  const scale = Math.min(w / ctx.canvas.width, h / ctx.canvas.height)
  ctx.canvas.style.width = ctx.canvas.width * scale + 'px'
  ctx.canvas.style.height = ctx.canvas.height * scale + 'px'
}
new ResizeObserver(fit).observe($('stage'))

function paint() {
  if (!globe || exportJob) return
  const { i, leg } = draw(ctx, globe, plan, time)
  $('elapsed').textContent = clock(time)
  $('timeline').value = time
  $('rail').style.setProperty('--x', (time / p.duration) * 100 + '%')
  if (i === lastIndex) return
  $('stop' + lastIndex)?.classList.remove('active')
  $('stop' + i)?.classList.add('active')
  lastIndex = i
  if (playing) scrollToStop(i)
  $('now').innerHTML = leg
    ? `<span>${esc(leg.a.name)}</span>${icon(symbol(leg.mode), 16)}<span>${esc(leg.b.name)}</span>`
    : ''
}
function playButton() {
  const k = playing ? 'pause' : 'play',
    b = $('player').querySelector('.play')
  b.innerHTML = icon(k, 18)
  b.title = t(k)
  b.setAttribute('aria-label', t(k))
}
function seek(v) {
  pause()
  still = false
  time = Math.max(0, Math.min(v, p.duration))
  paint()
  scrollToStop(plan.sample(time).i)
}
function advance(step) {
  const { i, leg } = plan.sample(time)
  if (!leg) return
  const j = step > 0 ? i + 1 : i - 1
  seek(plan.legs[j]?.mid ?? (j < 0 ? 0 : p.duration))
}
function tick(now) {
  if (!playing) return
  time = Math.max(0, Math.min((now - startTime) / 1000, p.duration))
  paint()
  if (time >= p.duration) {
    pause()
    return
  }
  frame = requestAnimationFrame(tick)
}
function silence() {
  soundToken++
  if (soundNode) {
    soundNode.stop()
    soundNode.disconnect()
    gain.disconnect()
    soundNode = null
  }
}
function pause() {
  if (!playing) return
  playing = false
  cancelAnimationFrame(frame)
  silence()
  playButton()
}
async function loadAudio() {
  if (p.music === 'off') return null
  const key = p.music === 'custom' ? musicFile : 'horizon'
  if (!ac) ac = new AudioContext()
  if (ac.state === 'suspended') await ac.resume()
  if (buffer && soundKey === key) return buffer
  const data =
    key === 'horizon'
      ? Uint8Array.from(atob(RF.music.split(',')[1]), (c) => c.charCodeAt(0)).buffer
      : await key.arrayBuffer()
  const decoded = await ac.decodeAudioData(data)
  soundKey = key
  buffer = decoded
  return buffer
}
async function playSound() {
  silence()
  const token = soundToken
  if (muted || p.music === 'off' || !playing) return
  try {
    const data = await loadAudio()
    if (token !== soundToken || !playing) return
    soundNode = ac.createBufferSource()
    soundNode.buffer = data
    soundNode.loop = true
    gain = ac.createGain()
    soundNode.connect(gain).connect(ac.destination)
    const now = ac.currentTime,
      remaining = p.duration - time,
      fade = Math.min(1, p.duration * 0.2)
    gain.gain.setValueAtTime(0.85 * Math.min(1, remaining / fade), now + Math.max(0, remaining - fade))
    gain.gain.linearRampToValueAtTime(0, now + remaining)
    soundNode.start(0, time % data.duration)
  } catch {
    if (token === soundToken) toast(t('audioError'))
  }
}
function play() {
  if (playing) return pause()
  if (!globe || !plan.legs.length || exportJob) return
  if (time >= p.duration - 0.02 || still) time = 0
  still = false
  playing = true
  startTime = performance.now() - time * 1000
  playButton()
  playSound()
  frame = requestAnimationFrame(tick)
}
function modal(title, body, actions = '', cls = '') {
  pause()
  dialog.className = cls
  dialog.innerHTML = `<div class="row"><h2 id="heading">${esc(title)}</h2>${ib('close', 'x', t('close'))}</div><div id="content">${body}</div>${actions ? `<div class="actions">${actions}</div>` : ''}`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
function closeModal() {
  if (tileJob) {
    tileJob.abort()
    tileJob = null
  }
  if (exportJob) {
    exportJob.abort()
    return
  }
  dialog.close()
  if (saveURL) {
    URL.revokeObjectURL(saveURL)
    saveURL = null
  }
}
dialog.addEventListener('cancel', (e) => {
  e.preventDefault()
  closeModal()
})
dialog.addEventListener('click', (e) => {
  if (e.target !== dialog) return
  const b = dialog.getBoundingClientRect()
  if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) closeModal()
})
const ok = (act, label) => btn('close', '', t('cancel')) + btn(act, '', t(label), 'primary')
const menu = (act, ic, disabled = false) => btn(act, ic, t(act), 'menu', disabled ? 'disabled' : '')
let index,
  draft,
  matches = [],
  matchIndex,
  bulk,
  importRows,
  replace,
  manual
function openEditor(i, coords = false) {
  index = i
  manual = coords
  const s = p.stops[i],
    prev = p.stops[i - 1]
  draft = s
  matches = []
  matchIndex = -1
  const countries = Places.getCountries(p.lang)
    .map((c) => option(c.iso, c.name, s?.iso || prev?.iso))
    .join('')
  modal(
    t(s ? 'edit' : 'add'),
    `<form id="location">
 ${
   coords
     ? `<label>${t('name')}<input id="placeName" required maxlength="100" value="${esc(s?.name || '')}"></label>
 <label>${t('pickCountry')}<select id="iso">${countries}</select></label>
 <div class="pair"><label>${t('lat')}<input type="number" step="any" min="-90" max="90" id="lat" value="${s?.lat ?? ''}" required></label>
 <label>${t('lon')}<input type="number" step="any" min="-180" max="180" id="lon" value="${s?.lon ?? ''}" required></label></div>`
     : `<label>${t('dest')}<input id="search" autocomplete="off" placeholder="${t('pick')}" maxlength="120" value="${esc(s?.name || '')}" required></label><div id="results"></div>
 <div class="hint" id="chosen">${s ? placeDetail(s) : t('placeHint')}</div>`
 }
 ${btn('coords', coords ? 'search' : 'map-pin', t(coords ? 'pick' : 'coords'), 'plain')}
 <div class="pair">
 <label>${t('month')}<select id="stopMonth">${ms(s?.month || prev?.month || 1)}</select></label>
 ${s && i < p.stops.length - 1 ? `<label>${t('toNext')}<select id="out">${vehicleOptions(s.mode)}</select></label>` : ''}
 ${!s && prev ? `<label>${t('fromPrev')} ${esc(prev.name)}<select id="in">${vehicleOptions(prev.mode)}</select></label>` : ''}
 </div><button type="submit" hidden></button></form>`,
    ok('commit', s ? 'apply' : 'add'),
  )
  $('location').onsubmit = (e) => {
    e.preventDefault()
    commit()
  }
  if (coords) {
    $('placeName').focus()
    return
  }
  const inp = $('search')
  inp.focus()
  inp.select()
  inp.oninput = () => {
    draft = null
    matches = Places.search(inp.value, 8, p.lang)
    matchIndex = matches.length ? 0 : -1
    $('chosen').textContent = matches.length || !inp.value ? t('placeHint') : t('noneFound')
    $('results').innerHTML = matches
      .map(
        (m, j) =>
          `<button type="button" data-match="${j}" data-act="match" class="result ${j ? '' : 'picked'}">${placeDetail(m)}</button>`,
      )
      .join('')
  }
  inp.onkeydown = (e) => {
    if (!matches.length) return
    if (e.key === 'Enter') {
      e.preventDefault()
      choose(matchIndex)
      return
    }
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return
    e.preventDefault()
    $('results').children[matchIndex].classList.remove('picked')
    matchIndex = (matchIndex + matches.length + (e.key === 'ArrowDown' ? 1 : -1)) % matches.length
    const el = $('results').children[matchIndex]
    el.classList.add('picked')
    el.scrollIntoView({ block: 'nearest' })
  }
}
function placeDetail(m) {
  const detail =
    m.kind === 'country'
      ? m.region
      : [m.region && m.region !== m.name ? m.region : '', cn(m)].filter(Boolean).join(', ')
  return `<span class="detail">${flag(m.iso)}<b>${esc(m.name)}</b><small>${esc(detail)}</small></span>`
}
function choose(j) {
  draft = matches[j]
  $('chosen').innerHTML = placeDetail(draft)
  $('search').value = draft.name
  matches = []
  $('results').innerHTML = ''
}
function commit() {
  if (!$('location').reportValidity()) return
  if (manual) {
    const iso = $('iso').value
    if (!$('placeName').value.trim()) return toast(t('wrong'))
    draft = {
      name: $('placeName').value,
      iso,
      country: Places.country(iso, p.lang),
      lat: $('lat').valueAsNumber,
      lon: $('lon').valueAsNumber,
    }
  } else if (!draft) {
    if (matches.length) choose(matchIndex)
    else {
      $('chosen').textContent = t('retrySearch')
      return
    }
  }
  const s = stop(draft, +$('stopMonth').value, $('out')?.value || p.stops[index]?.mode || 'Plane')
  const incoming = $('in')?.value
  closeModal()
  change(
    () => {
      p.stops[index] = s
      if (incoming) p.stops[index - 1].mode = incoming
    },
    incoming ? index - 1 : index,
  )
  scrollToStop(index)
}
function paste(restore = false) {
  if (!restore) {
    bulk = ''
    replace = true
  }
  modal(
    t('paste'),
    `<p>${t('listHelp')}</p><textarea id="bulk" aria-label="${t('paste')}" rows="7" placeholder="${esc(t('listExample'))}">${esc(bulk)}</textarea><label class="check"><input type="checkbox" id="replace" ${replace ? 'checked' : ''}>${t('replace')}</label><div id="error" role="alert"></div>`,
    ok('review', 'review'),
  )
  $('bulk').focus()
}
function review() {
  bulk = $('bulk').value
  replace = $('replace').checked
  const { rows, error } = parse(bulk, p.lang, replace ? 1 : p.stops.at(-1)?.month || 1)
  if (error || rows.length + (replace ? 0 : p.stops.length) > 500) {
    $('error').textContent = error > 0 ? t('unknown') + ' ' + error + '.' : t('limit')
    return
  }
  importRows = rows
  modal(
    t('review'),
    `<p>${t('notes')}</p><div class="review">${rows.map((r, i) => `<div class="row">${placeDetail(r)}<span>${esc(monthName(r.month, p.lang, 'short'))}</span>${i === rows.length - 1 ? '<span></span>' : icon(symbol(r.mode), 16)}</div>`).join('')}</div>`,
    btn('back', '', t('back')) + btn('import', '', t('import'), 'primary'),
  )
}
function guide() {
  modal(
    t('help'),
    `<p>${t('help1')}</p><p>${t('help2')}</p><p>${t('help3')}</p><p class="hint">${t('saveHint')}</p>
 <h3>${t('credits')}</h3><p class="hint">NASA Earth Observatory · Blue Marble<br>© <a href="https://www.geonames.org/" target="_blank" rel="noopener">GeoNames</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a> · GeographicLib<br>Flag Icons · Lucide · Inter · IBM Plex Sans · mp4-muxer</p>
 <details><summary>Third-party notices</summary><pre>${esc(RF.licenses)}</pre></details>`,
    btn('close', '', t('done'), 'primary'),
  )
}
function replaceProject(project) {
  if (project.music === 'custom') {
    project.music = 'off'
    toast(t('audioLost'))
  }
  closeModal()
  change(() => {
    tiles = []
    globe?.setTiles([])
    p = project
    musicFile = null
  }, 'poster')
  $('rows').scrollTop = 0
}
function save() {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2) + '\n'], { type: 'application/json' }))
  a.download = downloadName() + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
$('open').onchange = async (e) => {
  const file = e.target.files[0]
  if (!file) return
  e.target.value = ''
  try {
    if (file.size > 2e6) throw Error()
    replaceProject(validate(JSON.parse(await file.text())))
  } catch {
    toast(t('invalid'))
  }
}
$('sound').onchange = async (e) => {
  const file = e.target.files[0]
  if (!file) return
  e.target.value = ''
  try {
    if (!ac) ac = new AudioContext()
    const data = await ac.decodeAudioData(await file.arrayBuffer())
    change(() => {
      p.music = 'custom'
      musicFile = file
      buffer = data
      soundKey = file
    })
  } catch {
    toast(t('audioError'))
  }
}

function askMaps() {
  if (tiles.length) {
    tiles = []
    globe.setTiles([])
    refresh()
    return
  }
  const n = RFDetail.regions(p.stops).length
  modal(
    t('detail'),
    n
      ? `<p>${t('notice')}</p><p>${t('regions')} · ${n}</p><p class="hint"><a href="https://cloudless.eox.at/license-non-commercial" target="_blank" rel="noopener">EOxCloudless 2016 · CC BY 4.0</a></p>`
      : `<p>${t('noAreas')}</p>`,
    n ? ok('getMaps', 'getMaps') : btn('close', '', t('done')),
  )
}
async function maps() {
  const job = (tileJob = new AbortController()),
    requests = RFDetail.regions(p.stops)
  modal(
    t('getMaps'),
    '<progress id="tilesProgress" max="1" value="0"></progress>',
    btn('close', '', t('cancel')),
  )
  const loaded = await RFDetail.load(requests, job.signal, (v) => ($('tilesProgress').value = v))
  if (job.signal.aborted) return
  tileJob = null
  closeModal()
  if (!loaded.length) return toast(t('mapFail'))
  tiles = loaded
  globe.setTiles(tiles)
  refresh()
  toast(t('loaded') + ' · ' + tiles.length + ' / ' + requests.length)
}
function exportOptions() {
  if (!plan.legs.length || !globe) return
  const sizes = [1080, 720].map((n) => option(n, dimensions(p.ratio, n).join(' × ') + ' px', 1080)).join('')
  modal(
    t('export'),
    `<div class="filmTitle">${icon('film', 20)}<strong>${esc(p.title)}</strong></div>
 <p>${p.ratio} &nbsp;·&nbsp; ${seconds(p.duration)} &nbsp;·&nbsp; 30 fps &nbsp;·&nbsp; ${p.stops.length} ${t('stops')}</p>
 <label>${t('resolution')}<select id="size">${sizes}</select></label>
 ${p.music === 'off' ? '' : `<label class="check"><input id="includeAudio" type="checkbox" checked>${esc(p.music === 'custom' ? musicFile.name : 'Horizon')}</label>`}
 <p class="hint">${t('local')}</p>`,
    ok('generate', 'generate'),
  )
}
async function generate() {
  const [w, h] = dimensions(p.ratio, +$('size').value),
    withAudio = $('includeAudio')?.checked
  const job = (exportJob = new AbortController())
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d', { alpha: false })
  const end = plan.project.duration
  modal(
    t('render'),
    `<p id="message">${t('stay')}</p><div class="row"><progress id="progress" value="0" max="1"></progress><b id="percent">0%</b></div>`,
    btn('close', '', t('cancel'), 'outline'),
  )
  let last = 0
  try {
    const audio = withAudio ? await loadAudio() : null
    await Promise.all([
      document.fonts.ready,
      ...plan.countries.map((iso) =>
        getFlag(iso)
          .decode()
          .catch(() => {}),
      ),
    ])
    if (job.signal.aborted) return
    const { blob, extension } = await TravelExporter.run({
      canvas,
      render: (sec) => {
        draw(c, globe, plan, sec)
        if (performance.now() - last > 140) {
          ctx.drawImage(canvas, 0, 0, ctx.canvas.width, ctx.canvas.height)
          last = performance.now()
        }
      },
      audio,
      duration: end,
      fps: 30,
      signal: job.signal,
      onMode: (mode) => {
        $('message').textContent = t(mode === 'frames' ? 'stay' : 'live')
      },
      onProgress: (v) => {
        $('progress').value = v
        $('percent').textContent = Math.floor(v * 100) + '%'
      },
    })
    if (job.signal.aborted) return
    saveURL = URL.createObjectURL(blob)
    const filename = downloadName() + '.' + extension
    modal(
      t('ready'),
      `<div class="filmTitle">${icon('circle-check', 20)}<strong>${esc(filename)}</strong></div><p>${w} × ${h} &nbsp;·&nbsp; ${seconds(end)} &nbsp;·&nbsp; ${(blob.size / 1e6).toFixed(1)} MB</p>`,
      btn('close', '', t('done')) +
        `<a id="download" class="primary" href="${saveURL}" download="${esc(filename)}">${icon('download')} ${t('download')} ${extension.toUpperCase()}</a>`,
    )
  } catch (e) {
    if (!job.signal.aborted) {
      console.error(e)
      modal(t('error'), `<p>${t('retry')}</p>`, ok('export', 'back'))
    }
  } finally {
    exportJob = null
    canvas.width = 1
    canvas.height = 1
    if (job.signal.aborted) closeModal()
    paint()
  }
}
function expand() {
  const full = $('app').classList.toggle('full')
  const b = $('stageHeader').querySelector('button')
  b.innerHTML = icon(full ? 'minimize-2' : 'maximize-2')
  b.title = t(full ? 'shrink' : 'expand')
  b.setAttribute('aria-label', b.title)
}
document.addEventListener('click', (e) => {
  const button = e.target.closest('button[data-act]')
  if (!button) return
  const act = button.dataset.act,
    i = Number(button.closest('.stop')?.dataset.index ?? index)
  switch (act) {
    case 'tab':
      $('app').dataset.panel = button.dataset.tab
      break
    case 'close':
      closeModal()
      break
    case 'detail':
      askMaps()
      break
    case 'getMaps':
      maps()
      break
    case 'guide':
      guide()
      break
    case 'undo':
      undo(false)
      break
    case 'redo':
      undo(true)
      break
    case 'project':
      modal(
        t('project'),
        ['new', 'open', 'save', 'demo']
          .map((a, j) => menu(a, ['file-plus-2', 'folder-open', 'save', 'rotate-ccw'][j]))
          .join('') + `<p class="hint">${t('saveHint')}</p>`,
        '',
        'compact',
      )
      break
    case 'new':
      replaceProject(make(p.lang))
      $('app').dataset.panel = 'route'
      $('title').select()
      break
    case 'demo':
      replaceProject(make(p.lang, true))
      break
    case 'open':
      closeModal()
      $('open').click()
      break
    case 'save':
      closeModal()
      save()
      break
    case 'audio':
      $('sound').click()
      break
    case 'export':
      exportOptions()
      break
    case 'generate':
      generate()
      break
    case 'ratio':
      change(() => (p.ratio = button.dataset.ratio))
      break
    case 'jump':
      seek(plan.legs[i]?.mid ?? plan.legs.at(-1)?.end ?? 0)
      $('app').dataset.panel = 'preview'
      break
    case 'play':
      play()
      break
    case 'next':
      advance(1)
      break
    case 'prev':
      advance(-1)
      break
    case 'expand':
      expand()
      break
    case 'mute': {
      muted = !muted
      playSound()
      button.innerHTML = icon(muted ? 'volume-x' : 'volume-2')
      button.title = t(muted ? 'unmute' : 'mute')
      button.setAttribute('aria-label', button.title)
      break
    }
    case 'paste':
      paste()
      break
    case 'back':
      paste(true)
      break
    case 'review':
      review()
      break
    case 'import':
      closeModal()
      change(
        () => {
          p.stops = replace ? importRows : p.stops.concat(importRows)
        },
        replace ? 'poster' : p.stops.length - 1,
      )
      if (replace) $('rows').scrollTop = 0
      break
    case 'add':
      if (p.stops.length >= 500) return toast(t('limit'))
      openEditor(p.stops.length)
      break
    case 'edit':
      openEditor(i)
      break
    case 'more':
      index = i
      modal(
        p.stops[i].name,
        menu('edit', 'pencil') +
          menu('up', 'arrow-up', !i) +
          menu('down', 'arrow-down', i === p.stops.length - 1) +
          menu('remove', 'trash-2'),
        '',
        'compact',
      )
      break
    case 'up':
    case 'down': {
      const j = index + (act === 'up' ? -1 : 1)
      closeModal()
      change(() => {
        p.stops.splice(j, 0, p.stops.splice(index, 1)[0])
      }, j)
      break
    }
    case 'remove':
      closeModal()
      change(() => p.stops.splice(index, 1), Math.max(0, index - 1))
      break
    case 'coords':
      openEditor(index, !manual)
      break
    case 'match':
      choose(+button.dataset.match)
      break
    case 'commit':
      commit()
      break
  }
})

document.addEventListener('change', (e) => {
  const el = e.target,
    { value: v, dataset: d, id } = el
  if (id === 'title') {
    const title = v.trim() || t('untitled')
    editField('title', title)
    el.value = p.title
  } else if (id === 'language') {
    change(() => {
      const demo = make(p.lang, true),
        isDemo = JSON.stringify(p.stops) === JSON.stringify(demo.stops)
      if (isDemo) {
        const next = make(v, true)
        p.stops = next.stops
        if (p.title === demo.title) p.title = next.title
      }
      p.lang = v
      p.stops.forEach((s) => (s.country = cn(s)))
    })
  } else if (id === 'duration' || id === 'year') {
    if (!el.validity.valid || !Number.isFinite(el.valueAsNumber)) {
      el.value = p[id]
      toast(t('wrong'))
      return
    }
    editField(id, el.valueAsNumber)
  } else if (id === 'music') {
    pause()
    if (v === 'custom') {
      el.value = p.music
      $('sound').click()
    } else change(() => (p.music = v))
  } else if (d.setting) change(() => (p[d.setting] = el.checked))
  else if (d.mode !== undefined) change(() => (p.stops[+d.mode].mode = v), +d.mode)
  else if (d.month !== undefined) change(() => (p.stops[+d.month].month = +v), Math.max(0, +d.month - 1))
})
$('screen').onclick = play
document.addEventListener('input', (e) => {
  if (e.target.id === 'timeline') seek(+e.target.value)
})
document.addEventListener('keydown', (e) => {
  if (dialog.open) return
  if (e.key === 'Escape' && $('app').classList.contains('full')) expand()
  if (e.target.matches('input,textarea,select')) {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur()
    return
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    undo(e.shiftKey)
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    save()
  }
  if (e.code === 'Space' && !e.target.closest('button,a')) {
    e.preventDefault()
    play()
  }
})
window.addEventListener('pageshow', () => {
  if (globe) {
    fit()
    paint()
  }
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !exportJob) pause()
})
async function start() {
  $('load').textContent = t('loading')
  refresh()
  const im = new Image()
  im.src = RF.earth
  await Promise.all([
    im.decode(),
    document.fonts.load('700 48px Inter', 'München Č'),
    document.fonts.load('550 15px "IBM Plex Sans"', 'Video'),
  ])
  globe = new TravelGlobe({ image: im })
  refresh()
  $('load').hidden = true
  if (needsAudio) toast(t('audioLost'))
}
start().catch((e) => {
  console.error(e)
  $('load').textContent = e.message
})
