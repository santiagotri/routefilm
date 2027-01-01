// The public release is a single, network-independent browser document.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const root = dirname(fileURLToPath(import.meta.url))
const read = (name) => readFileSync(join(root, name), 'utf8')
const data = (file, type) =>
  'data:' + type + ';base64,' + readFileSync(join(root, 'assets', file)).toString('base64')
const licenses = readdirSync(join(root, 'licenses'))
  .filter((n) => n.endsWith('.txt'))
  .sort()
  .map((n) => n + '\n\n' + read('licenses/' + n))
  .join('\n\n')
const bundle = {
  licenses,
  earth: data('earth.jpg', 'image/jpeg'),
  music: data('horizon.m4a', 'audio/mp4'),
  icons: JSON.parse(read('assets/icons.json')),
  flags: JSON.parse(read('assets/flags.json')),
}
const styles = read('style.css').replace(
  /url\(['"]?assets\/([\w.-]+)['"]?\)/g,
  (_, file) => 'url("' + data(file, 'font/woff2') + '")',
)
const scripts = [
  'vendor/geographiclib-geodesic.min.js',
  'vendor/mp4-muxer.min.js',
  'geo/geo.js',
  'js/models.js',
  'js/planet.js',
  'js/detail.js',
  'js/animation.js',
  'js/export.js',
  'js/text.js',
  'js/project.js',
  'js/app.js',
]
const code = ['window.RF=' + JSON.stringify(bundle), ...scripts.map(read)]
const html = read('template.html')
  .replace('<!-- styles -->', () => '<style>\n' + styles + '\n</style>')
  .replace('<!-- scripts -->', () =>
    code.map((s) => '<script>\n' + s.replace(/<\/script/gi, '<\\/script') + '\n</script>').join('\n'),
  )
writeFileSync(join(root, 'index.html'), html)
console.log('Built index.html (' + (Buffer.byteLength(html) / 1048576).toFixed(2) + ' MiB)')
