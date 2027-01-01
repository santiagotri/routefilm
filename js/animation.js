/* Routefilm. The itinerary is the only source of timing, distance and camera data. */
;(function () {
  'use strict'
  const PI = Math.PI,
    R = 6371,
    rad = PI / 180,
    TAU = 2 * PI
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
  function ease(t, a = 0, b = 1) {
    const x = clamp((t - a) / (b - a))
    return x * x * (3 - 2 * x)
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const sum = (a, b, r = 1, s = 1) => [a[0] * r + b[0] * s, a[1] * r + b[1] * s, a[2] * r + b[2] * s]
  const unit = (a) => {
    const l = Math.hypot(...a) || 1
    return a.map((x) => x / l)
  }
  const xyz = ({ lon, lat }) => [
    Math.cos(lon * rad) * Math.cos(lat * rad),
    Math.sin(lon * rad) * Math.cos(lat * rad),
    Math.sin(lat * rad),
  ]
  const ll = (p) => [Math.atan2(p[1], p[0]) / rad, Math.asin(clamp(p[2], -1, 1)) / rad]
  const colors = [
    '#52e8e0',
    '#ffae70',
    '#68ecae',
    '#ffd363',
    '#a7beff',
    '#ff89ac',
    '#42dbed',
    '#fb9975',
    '#7bd898',
  ]
  const flags = new Map()
  function getFlag(iso) {
    if (!flags.has(iso)) {
      const im = new Image()
      im.src = 'data:image/png;base64,' + (RF.flags[iso] || RF.flags.XX)
      flags.set(iso, im)
    }
    return flags.get(iso)
  }
  function paintFlag(ctx, iso, x, y, w, h) {
    const im = getFlag(iso)
    if (!im.naturalWidth) return
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, h * 0.11)
    ctx.clip()
    ctx.drawImage(im, x, y, w, h)
    ctx.restore()
  }
  function path(a, b, mode) {
    const theta = Math.acos(clamp(dot(a, b), -1, 1))
    const right = unit(
      Math.abs(Math.sin(theta)) < 1e-9
        ? cross(a, Math.abs(a[2]) < 0.86 ? [0, 0, 1] : [0, 1, 0])
        : cross(a, b),
    )
    const along = cross(right, a)
    const offset = Math.min(0.064, theta * (mode === 'Plane' ? 0.044 : 0.071))
    return (t) => {
      if (t <= 0 || theta < 1e-9) return a
      if (t >= 1) return b
      return unit(
        sum(sum(a, along, Math.cos(theta * t), Math.sin(theta * t)), right, 1, offset * Math.sin(PI * t)),
      )
    }
  }
  function km(a, b) {
    return geodesic.Geodesic.WGS84.Inverse(a.lat, a.lon, b.lat, b.lon).s12 / 1000
  }
  const isSpanish = (lang) => lang === 'es'
  const fmt = (n, lang) => Math.round(n).toLocaleString(isSpanish(lang) ? 'es-CO' : 'en-US')
  function roundRect(ctx, x, y, w, h, r, fill) {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fillStyle = fill
    ctx.fill()
  }
  function shadow(ctx) {
    ctx.shadowColor = 'rgba(0,7,19,.7)'
    ctx.shadowBlur = 10
    ctx.shadowOffsetY = 4
  }
  function text(ctx, s, x, y, size, weight = 670, color = 'white', max = 1400) {
    ctx.font = weight + ' ' + size + 'px Inter, sans-serif'
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(s, x, y, max)
  }
  function camera(target, dist, tilt, bearing, W, H, high) {
    const focal = Math.max(W, H) * (W < H ? 1.1 : 0.96)
    const d = (dist * focal) / (R * W)
    const latEast = unit(cross([0, 0, 1], target)),
      latNorth = cross(target, latEast)
    const east = sum(latEast, latNorth, Math.cos(bearing), -Math.sin(bearing))
    const north = sum(latNorth, latEast, Math.cos(bearing), Math.sin(bearing))
    const cx = W * 0.5,
      cy = H * (W < H ? 0.477 : 0.483)
    const up = sum(north, target, Math.cos(tilt), Math.sin(tilt))
    const back = sum(target, north, Math.cos(tilt), -Math.sin(tilt))
    const eye = sum(target, back, 1, d)
    function project(pt) {
      const v = sum(pt, eye, 1, -1),
        z = -dot(v, back),
        scale = focal / Math.max(0.000001, z)
      return [cx + dot(v, east) * scale, cy - dot(v, up) * scale, (dot(pt, eye) - 1) / d]
    }
    return { center: target, east, north, d, tilt, focal, cx, cy, high, project }
  }
  function makePlan(project, tiles = []) {
    const { stops, duration } = project,
      pts = stops.map(xyz),
      legs = []
    const intro = Math.min(duration * 0.118, 1.35),
      outro = Math.min(duration * 0.17, 2.95)
    let total = 0,
      weight = 0,
      avg = [0, 0, 0]
    const unique = new Set(),
      countries = new Set()
    for (let i = 0; i < stops.length; i++) {
      const a = stops[i],
        b = stops[i + 1]
      unique.add(a.iso + '_' + a.lat.toFixed(4) + '_' + a.lon.toFixed(4))
      countries.add(a.iso)
      avg = sum(avg, pts[i])
      getFlag(a.iso)
      if (!b) break
      const distance = km(a, b),
        mode = a.mode,
        at = path(pts[i], pts[i + 1], mode)
      const w = 0.68 + Math.log1p(distance / 55) * 0.135 + Math.min(1, distance / 8000) * 0.76
      const hiRes = tiles.length && RFDetail.covers(tiles, a, b)
      const size = Math.min(
        15500,
        Math.max(hiRes ? 30 : 210, distance * (2.85 - 0.97 * ease(distance, 1000, 7500))),
      )
      legs.push({
        a,
        b,
        i,
        mode,
        at,
        distance,
        base: total,
        w,
        size,
        track: Array.from({ length: 113 }, (_, j) => at(j / 112)),
      })
      weight += w
      total += distance
    }
    // Balance the final view between distant stops, even when one region is visited often.
    let center = Math.hypot(...avg) < 0.001 ? pts[0] : unit(avg)
    if (pts.length > 1) {
      let low = 1
      for (let i = 0; i < pts.length; i++)
        for (let j = 0; j < i; j++) {
          const d = dot(pts[i], pts[j])
          if (d < low && d > -0.99999) {
            low = d
            center = unit(sum(pts[i], pts[j]))
          }
        }
    }
    let time = intro
    for (const l of legs) {
      l.start = time
      l.span = (l.w * (duration - intro - outro)) / weight
      time += l.span
      l.end = time
      l.mid = l.start + l.span / 2
    }
    // Use the same binary search during playback, scrubbing and frame-accurate export.
    function sample(t) {
      if (!legs.length) return { i: 0, u: 0, f: 0, km: 0, leg: null }
      let i = 0,
        b = legs.length - 1
      while (i < b) {
        const m = (i + b) >> 1
        if (legs[m].end <= t) i = m + 1
        else b = m
      }
      const leg = legs[i],
        f = clamp((t - leg.start) / leg.span)
      const u = 0.14 * f + 0.86 * ease(f)
      return { i, u, f, leg, km: leg.base + u * leg.distance }
    }
    return {
      project,
      detail: tiles.length > 0,
      pts,
      legs,
      total,
      intro,
      outro,
      center,
      countries: [...countries],
      unique: unique.size,
      sample,
    }
  }
  function shot(plan, t, state, W, H) {
    const { pts, project, legs, intro, outro } = plan,
      { duration } = project
    const { i, leg: l, u, f } = state
    if (!l) return camera(pts[0] || xyz({ lat: 31, lon: -25 }), W < H ? 12900 : 22400, 0, 0, W, H, 1)
    const end = ease(t, duration - outro + 0.05 * outro, duration - 0.3 * outro)
    const enter = ease(t, 0, intro)
    const peak = l.size,
      first = Math.min(peak, Math.max(250, peak * 0.225))
    const last = Math.min(peak, Math.max(260, peak * 0.23))
    const z0 = i === 0 ? first : Math.sqrt(legs[i - 1].size * peak)
    const z1 = i === legs.length - 1 ? last : Math.sqrt(legs[i + 1].size * peak)
    const zz = f < 0.5 ? z0 : z1
    const z = Math.exp(Math.log(zz) + (Math.log(peak) - Math.log(zz)) * ease(Math.min(f, 1 - f), 0, 0.43))
    const startZoom = Math.min(16200, Math.max(1400, first * 3.1))
    let scale = Math.exp(Math.log(startZoom) * (1 - enter) + Math.log(z) * enter)
    scale = Math.exp(Math.log(scale) * (1 - end) + Math.log(20700) * end)
    const view = l.at(
      clamp(u + (0.5 - u) * 0.59 * Math.sin(PI * f) ** 1.55 * Math.min(1, z / (2.5 * l.distance || 1))),
    )
    const point = end ? path(view, plan.center, 'Plane')(end ** 2) : view
    const high = ease(Math.log(scale), Math.log(1280), Math.log(7200))
    const tilt = (1 - high) * (W < H ? 0.604 : 0.738) + Math.sin(t * 0.57) * 0.036 * (1 - high)
    const bearing = (0.195 * Math.sin(t * 0.29 + 0.72) + 0.083 * Math.sin(t * 0.73)) * (1 - end)
    return camera(
      point,
      scale * (W < H ? 0.744 + 0.141 * high - 0.215 * end : 1),
      tilt,
      bearing,
      W,
      H,
      high,
    )
  }
  function paintPaths(ctx, plan, state, cam, t, W, H) {
    const { leg, i, u } = state,
      fin = ease(t, plan.project.duration - plan.outro, plan.project.duration - 0.4)
    ctx.save()
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    for (let j = cam.high > 0.01 || fin ? 0 : Math.max(0, i - 11); j <= i; j++) {
      const l = plan.legs[j],
        active = j === i
      const opacity = active
        ? 1
        : Math.max(0.39 * cam.high, 0.92 * fin, 0.88 * (1 - ease(i - j + u, 1, 10)))
      if (opacity < 0.01) continue
      const projected = l.track.map(cam.project)
      if (
        projected.every((p) => p[2] < 0) ||
        projected.every((p) => p[0] < 0) ||
        projected.every((p) => p[0] > W) ||
        projected.every((p) => p[1] < 0) ||
        projected.every((p) => p[1] > H)
      )
        continue
      const length = projected.length - 1,
        idx = Math.floor(length * u)
      const loc = active ? cam.project(l.at(u)) : null
      function stroke(pts, a, dash) {
        ctx.beginPath()
        let cont = false
        for (const [x, y, v] of pts) {
          if (v < 0 || Math.max(Math.abs(x), Math.abs(y)) > 1e6) {
            cont = false
            continue
          }
          if (cont) ctx.lineTo(x, y)
          else ctx.moveTo(x, y)
          cont = true
        }
        ctx.globalAlpha = a
        ctx.strokeStyle = colors[j % colors.length]
        ctx.setLineDash(dash)
        ctx.lineWidth = active ? 10 : 6.7
        ctx.stroke()
      }
      if (!active) stroke(projected, opacity, [])
      else {
        stroke([loc, ...projected.slice(idx + 1)], 0.42, [12, 21])
        stroke([...projected.slice(0, idx + 1), loc], 1, [])
      }
    }
    ctx.restore()
  }
  function labels(ctx, plan, cam, state, t, W, H) {
    const { project, pts } = plan,
      { i, leg, u, f } = state
    const last = leg && i === plan.legs.length - 1,
      ending = 1 - ease(t, project.duration - 0.83 * plan.outro, project.duration - 0.52 * plan.outro)
    const len = leg ? 2 : 1,
      positions = []
    for (let j = 0; j < len; j++) {
      const s = project.stops[i + j],
        p = cam.project(pts[i + j])
      if (!s) continue
      const active = j ? u : 1 - u
      const a =
        (len === 1 ? 1 : j ? ease(f, 0.05, 0.24) : 1 - ease(f, 0.71, 0.94)) *
        ease(p[2], 0.005, 0.15) *
        ending
      const k = 0.92 + 0.11 * active
      ctx.font = '710 ' + (s.name.length > 18 ? 42 : 48) + 'px Inter, sans-serif'
      const w = Math.min(W - 135, (ctx.measureText(s.name).width + (project.flags ? 115 : 60)) * k)
      const h = 80 * k
      const x = clamp(p[0], w / 2 + 47, W - w / 2 - 47)
      const minY = H > W ? 455 : 158,
        maxY = H > W ? 1345 : 805
      const y = clamp(p[1] - 80, minY, maxY)
      const alpha =
        a *
        ease(p[0], -75, 36) *
        ease(W - p[0], -75, 36) *
        ease(p[1], minY - 95, minY + 28) *
        ease(p[1], maxY + 170, maxY + 42)
      positions.push({ x, y, p, s, k, w, h, alpha, minY, maxY })
    }
    if (positions.length === 2) {
      const [a, b] = positions
      const lower = a.p[1] > b.p[1] ? a : b
      const other = lower === a ? b : a
      const overlap = ease(Math.abs(a.x - b.x), (a.w + b.w) / 2 + 110, (a.w + b.w) / 2 - 15)
      // Keep the two names legible when the stops are closer than their label widths.
      const slide = overlap * (1 - ease(Math.abs(a.p[1] - b.p[1]), 175, 350))
      lower.y += slide * (Math.min(lower.maxY, lower.p[1] + 82) - lower.y)
      if (Math.abs(lower.x - other.x) < (a.w + b.w) / 2 + 15 && lower.y - other.y < 104) {
        const offset = (104 - lower.y + other.y) / 2
        lower.y = clamp(lower.y + offset, lower.minY + 104, lower.maxY)
        other.y = clamp(Math.min(other.y - offset, lower.y - 104), other.minY, other.maxY)
      }
    }
    for (const { p, x, y, s, k, w, h, alpha } of positions) {
      if (alpha < 0.005) continue
      ctx.save()
      ctx.globalAlpha = alpha
      const toX = clamp(p[0], x - w / 2 + 26, x + w / 2 - 26)
      ctx.beginPath()
      ctx.moveTo(p[0], p[1])
      ctx.lineTo(toX, y)
      ctx.strokeStyle = 'rgba(189,224,255,.77)'
      ctx.lineWidth = 3
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(p[0], p[1], 9, 0, TAU)
      ctx.strokeStyle = 'white'
      ctx.fillStyle = '#1789ff'
      ctx.fill()
      ctx.stroke()
      ctx.save()
      shadow(ctx)
      roundRect(ctx, x - w / 2, y - h / 2, w, h, 33 * k, '#1685ff')
      ctx.restore()
      if (project.flags) paintFlag(ctx, s.iso, x - w / 2 + 26 * k, y - 18 * k, 49 * k, 36 * k)
      text(
        ctx,
        s.name,
        x + (project.flags ? 30 * k : 0),
        y + 2 * k,
        (s.name.length > 18 ? 42 : 48) * k,
        710,
        'white',
        w - (project.flags ? 108 : 50) * k,
      )
      ctx.restore()
    }
  }
  function meter(ctx, v, lang, W, H) {
    const str = fmt(v, lang),
      cy = W < H ? 321 : 96,
      center = W < H ? W / 2 : W - 249
    const w = 196 + str.length * 42
    ctx.save()
    ctx.translate(center, cy)
    if (W >= H) ctx.scale(0.81, 0.81)
    roundRect(ctx, -w / 2, -56, w, 112, 56, 'rgba(5,21,42,.86)')
    ctx.strokeStyle = 'rgba(186,222,255,.42)'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.translate(-w / 2 + 54, 0)
    ctx.strokeStyle = '#72edcc'
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.moveTo(-12, 18)
    ctx.lineTo(13, 18)
    ctx.bezierCurveTo(28, 18, 28, 0, 13, 0)
    ctx.lineTo(-8, 0)
    ctx.bezierCurveTo(-23, 0, -23, -18, -8, -18)
    ctx.lineTo(14, -18)
    ctx.stroke()
    ctx.fillStyle = '#72edcc'
    for (const [x, y] of [
      [-12, 18],
      [14, -18],
    ]) {
      ctx.beginPath()
      ctx.arc(x, y, 7, 0, TAU)
      ctx.fill()
    }
    text(ctx, str, 46 + str.length * 21, 2, 65, 710)
    text(ctx, 'km', 91 + str.length * 42, 8, 42, 580, '#d4e6f4')
    ctx.restore()
  }
  function footer(ctx, plan, state, t, W, H) {
    const p = plan.project,
      lang = p.lang,
      { i, leg, f } = state
    const ss = p.stops
    if (!ss.length) return
    const tail = leg ? ease(t, p.duration - plan.outro * 0.83, p.duration - plan.outro * 0.55) : 0
    const chosen = leg && f >= 0.585 ? ss[i + 1] : ss[i]
    const different = leg && (ss[i].iso !== ss[i + 1].iso || ss[i].month !== ss[i + 1].month)
    ctx.save()
    ctx.globalAlpha = (1 - tail) * (different ? 0.62 + 0.38 * ease(Math.abs(f - 0.585), 0, 0.071) : 1)
    const y = W < H ? 1498 : 946
    let name = Places.country(chosen.iso, lang) || chosen.country
    if (p.showCountry) {
      ctx.save()
      shadow(ctx)
      ctx.font = '650 58px Inter, sans-serif'
      const tw = Math.min(W - 230, ctx.measureText(name).width)
      text(ctx, name, W / 2 + (p.flags ? 36 : 0), y, 58, 650, 'white', tw)
      if (p.flags) paintFlag(ctx, chosen.iso, W / 2 - tw / 2 - 40, y - 23, 60, 45)
      ctx.restore()
    }
    if (p.months) {
      const month = new Intl.DateTimeFormat(lang, { month: 'long' }).format(
        new Date(2000, chosen.month - 1, 1),
      )
      shadow(ctx)
      text(
        ctx,
        month.toUpperCase() + '   ' + p.year,
        W / 2,
        y + (p.showCountry ? 65 : 0),
        W < H ? 34 : 30,
        660,
      )
    }
    ctx.restore()
    if (!tail || !p.ending) return
    const es = isSpanish(lang)
    const nc = plan.countries.length,
      nd = plan.unique
    const summary =
      nd +
      (es
        ? nd === 1
          ? ' destino en '
          : ' destinos en '
        : nd === 1
          ? ' destination in '
          : ' destinations in ') +
      nc +
      (es ? (nc === 1 ? ' país' : ' países') : nc === 1 ? ' country' : ' countries')
    ctx.save()
    ctx.globalAlpha = ease(t, p.duration - plan.outro * 0.54, p.duration - plan.outro * 0.29)
    const bottom = W < H ? 1465 : 945
    shadow(ctx)
    text(ctx, p.title || String(p.year), W / 2, bottom - 52, W < H ? 78 : 62, 740, 'white', W * 0.84)
    text(ctx, summary, W / 2, bottom + 34, W < H ? 45 : 38, 550, 'white', W * 0.84)
    if (p.flags && nc <= 16) {
      const width = Math.min(50, (0.8 * W) / nc)
      plan.countries.forEach((iso, j) =>
        paintFlag(ctx, iso, W / 2 + (j - nc / 2) * width + 5, bottom + 82, width - 10, (width - 10) * 0.75),
      )
    }
    ctx.restore()
  }
  function draw(ctx, globe, plan, t) {
    const W = ctx.canvas.width,
      H = ctx.canvas.height,
      h = Math.min(W, H) / 1080,
      w = W / h,
      height = H / h
    const state = plan.sample(t),
      { leg, i, u, f } = state
    const cam = shot(plan, t, state, w, height),
      p = plan.project
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    globe.draw(ctx, { ...cam, cx: cam.cx * h, cy: cam.cy * h, focal: cam.focal * h })
    ctx.save()
    ctx.scale(h, h)
    if (leg) paintPaths(ctx, plan, state, cam, t, w, height)
    ctx.restore()
    if (leg && f > 0 && f < 1) {
      const pos = cam.project(leg.at(u)),
        a = cam.project(leg.at(clamp(u - 0.035))),
        b = cam.project(leg.at(clamp(u + 0.035)))
      const angle = Math.atan2(b[0] - a[0], a[1] - b[1])
      const opacity = ease(f, 0, 0.115) * ease(f, 1, 0.885)
      const size = { Plane: 172, Train: 181, Boat: 135, Car: 107 }[leg.mode]
      globe.vehicle(ctx, {
        mode: leg.mode,
        x: pos[0] * h,
        y: (pos[1] - 6) * h,
        angle,
        size: size * h * (0.75 + opacity * 0.25),
        opacity,
      })
    }
    ctx.save()
    ctx.scale(h, h)
    if (p.stops.length) labels(ctx, plan, cam, state, t, w, height)
    footer(ctx, plan, state, t, w, height)
    if (p.counter && p.stops.length) meter(ctx, state.km, p.lang, w, height)
    if (plan.detail) {
      const y = height - 59
      roundRect(ctx, w / 2 - 475, y - 22, 950, 69, 18, 'rgba(4,16,29,.77)')
      text(
        ctx,
        'EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH https://eox.at',
        w / 2,
        y,
        22,
        500,
        'white',
        915,
      )
      text(
        ctx,
        'Contains modified Copernicus Sentinel data 2016 & 2017 · CC BY 4.0',
        w / 2,
        y + 27,
        22,
        500,
        'white',
        915,
      )
    }
    ctx.restore()
    return state
  }
  window.RFVideo = { makePlan, draw, km, fmt, getFlag, ll }
})()
