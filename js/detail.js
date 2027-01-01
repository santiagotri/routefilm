/* Requests are opt-in and restricted to regional bounding boxes.
   No route, title, timestamps or precise stop coordinates go to the map service. */
window.RFDetail = (() => {
  const rad = Math.PI / 180
  function regions(stops) {
    const requests = []
    const distances = stops.map((s, i) => (i ? RFVideo.km(s, stops[i - 1]) : Infinity))
    const seen = new Set()
    for (const [i, s] of stops.entries()) {
      const distance = Math.min(distances[i], distances[i + 1] ?? Infinity)
      if (distance > 800 || Math.abs(s.lat) > 80) continue
      const coverage = distance < 65 ? 2 : distance < 250 ? 7 : 18
      const dy = coverage / 2,
        dx = Math.min(45, dy / Math.cos(s.lat * rad))
      const granularity = coverage / 4
      const lon = granularity * Math.round(s.lon / granularity)
      const lat = granularity * Math.round(s.lat / granularity)
      if (
        requests.some(
          (r) =>
            r.size === coverage && Math.abs(lon - r.lon) < 0.6 * dx && Math.abs(lat - r.lat) < 0.6 * dy,
        )
      )
        continue
      const bbox = [Math.max(-180, lon - dx), lat - dy, Math.min(180, lon + dx), lat + dy].map(
        (n) => Math.round(n * 10) / 10,
      )
      const key = bbox.join(',')
      if (!seen.has(key)) requests.push({ lon, lat, size: coverage, bbox, key })
      seen.add(key)
    }
    return requests.sort((a, b) => a.size - b.size).slice(0, 24)
  }
  async function fetchTile(r, signal) {
    const endpoint =
      'https://tiles.maps.eox.at/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=s2cloudless&SRS=EPSG:4326&BBOX='
    const controller = new AbortController()
    const abort = () => controller.abort()
    signal.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(abort, 18000)
    try {
      const response = await fetch(endpoint + r.key + '&WIDTH=1200&HEIGHT=1200&FORMAT=image/jpeg&STYLES=', {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      })
      if (!response.ok || !response.headers.get('content-type')?.startsWith('image/jpeg'))
        throw Error('Image unavailable')
      const url = URL.createObjectURL(await response.blob())
      try {
        const image = new Image()
        image.src = url
        await image.decode()
        return { ...r, image }
      } finally {
        URL.revokeObjectURL(url)
      }
    } finally {
      signal.removeEventListener('abort', abort)
      clearTimeout(timer)
    }
  }
  async function load(requests, signal, progress) {
    const tiles = []
    let index = 0,
      done = 0
    async function worker() {
      while (!signal.aborted && index < requests.length) {
        const region = requests[index++]
        try {
          tiles.push(await fetchTile(region, signal))
        } catch {}
        if (!signal.aborted) progress(++done / requests.length)
      }
    }
    await Promise.all([worker(), worker()])
    return tiles.sort((a, b) => b.size - a.size)
  }
  function covers(tiles, a, b) {
    return [a, b].every((s) =>
      tiles.some(
        ({ bbox: [w, south, e, north] }) => s.lat >= south && s.lat <= north && s.lon >= w && s.lon <= e,
      ),
    )
  }
  return { regions, load, covers }
})()
