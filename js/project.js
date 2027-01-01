// A stop stores the vehicle used to leave it. The last value is dormant.
;(function () {
  'use strict'
  const modes = ['Plane', 'Train', 'Car', 'Boat']
  const number = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
  const bounded = (s, n) => typeof s === 'string' && s.trim().length > 0 && s.length <= n
  const codeSet = new Set(Places.countries.map((c) => c.iso))
  const prefs = ['counter', 'flags', 'months', 'showCountry', 'ending']
  const fold = (s) =>
    s
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f.]/g, '')
  const monthName = (i, lang, style = 'long') =>
    new Intl.DateTimeFormat(lang, { month: style }).format(new Date(2000, i - 1, 1))
  const months = new Map()
  for (let i = 1; i <= 12; i++) {
    months.set(String(i), i)
    months.set(String(i).padStart(2, '0'), i)
    for (const lang of ['en', 'es'])
      for (const length of ['short', 'long']) months.set(fold(monthName(i, lang, length)), i)
  }
  const vehicles = new Map()
  ;[
    ['plane', 'flight', 'airplane', 'avion', 'vuelo', 'air'],
    ['train', 'tren', 'rail'],
    ['car', 'carro', 'coche', 'auto', 'road', 'x'],
    ['boat', 'ferry', 'barco', 'ship', 'bote'],
  ].forEach((entries, i) => entries.forEach((v) => vehicles.set(v, modes[i])))
  function stop(place, month = 1, mode = 'Plane') {
    const { name, country, iso, lat, lon } = place
    return { name: name.trim(), country, iso, lat, lon, month, mode }
  }
  function make(lang, example = false) {
    const title = example
      ? lang === 'es'
        ? 'Rumbo al norte'
        : 'Northbound'
      : RFText.untitled[+(lang === 'es')]
    const stops = example
      ? ['New York', 'Paris', 'Amsterdam', 'Copenhagen', 'Oslo', 'Stockholm'].map((q, i) =>
          stop(Places.search(q, 1, lang)[0], i < 2 ? 6 : i < 4 ? 7 : 8, modes[[0, 1, 2, 3, 1, 0][i]]),
        )
      : []
    return {
      version: 1,
      lang,
      title,
      year: new Date().getFullYear(),
      duration: 30,
      ratio: '9:16',
      music: 'horizon',
      counter: true,
      flags: true,
      showCountry: true,
      months: true,
      ending: true,
      stops,
    }
  }
  function validate(raw) {
    function check(v) {
      if (!v) throw new Error('Invalid project')
    }
    check(raw && [1, undefined].includes(raw.version) && ['es', 'en'].includes(raw.lang))
    const p = make(raw.lang)
    check(bounded(raw.title, 60) && Number.isInteger(raw.year) && number(raw.year, 1, 9999))
    check(
      number(raw.duration, 3, 180) &&
        ['9:16', '16:9', '1:1'].includes(raw.ratio) &&
        ['horizon', 'custom', 'off'].includes(raw.music),
    )
    for (const key of prefs) {
      check(typeof raw[key] === 'boolean')
      p[key] = raw[key]
    }
    for (const key of ['title', 'year', 'duration', 'ratio', 'music']) p[key] = raw[key]
    check(Array.isArray(raw.stops) && raw.stops.length <= 500)
    p.stops = raw.stops.map((s) => {
      check(
        bounded(s.name, 100) &&
          codeSet.has(s.iso) &&
          number(s.lat, -90, 90) &&
          number(s.lon, -180, 180) &&
          Number.isInteger(s.month) &&
          number(s.month, 1, 12) &&
          modes.includes(s.mode),
      )
      return stop({ ...s, country: Places.country(s.iso, p.lang) }, s.month, s.mode)
    })
    return p
  }
  function parse(text, lang, initial = 1) {
    const rows = []
    let month = initial
    for (const [i, line] of text.split(/\r?\n/).entries()) {
      if (!line.trim()) continue
      const parts = line.split(/[,;\t|]/).map((s) => s.trim())
      let mode = 'Plane',
        hasMonth = false,
        hasMode = false
      while (parts.length > 1) {
        const k = fold(parts.at(-1))
        if (months.has(k) && !hasMonth) {
          month = months.get(k)
          hasMonth = true
        } else if (vehicles.has(k) && !hasMode) {
          mode = vehicles.get(k)
          hasMode = true
        } else if (k) break
        parts.pop()
      }
      const hit = parts.length <= 2 && parts[0] && Places.search(parts.join(', '), 1, lang)[0]
      if (!hit) return { error: i + 1 }
      rows.push(stop(hit, month, mode))
      if (rows.length > 500) return { error: -1 }
    }
    return rows.length ? { rows } : { error: 1 }
  }
  function dimensions(ratio, size) {
    const long = (16 / 9) * size
    return ratio === '1:1' ? [size, size] : ratio === '9:16' ? [size, long] : [long, size]
  }
  window.RFProject = { make, modes, prefs, stop, validate, parse, monthName, dimensions }
})()
