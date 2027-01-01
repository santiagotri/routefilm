// Run with "node tests/project.cjs". No test server, DOM or network connection is needed.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const root = path.join(__dirname, '..')
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
global.window = global
global.RF = { flags: JSON.parse(read('assets/flags.json')) }
global.Image = class {}
global.geodesic = require('../vendor/geographiclib-geodesic.min.js')
for (const script of ['geo/geo', 'js/text', 'js/detail', 'js/project', 'js/animation'])
  require('../' + script + '.js')
const { make, parse, validate, dimensions } = RFProject
const { makePlan, km } = RFVideo
for (const { iso } of Places.countries) assert.ok(RF.flags[iso], iso)
const demo = make('en', true)
assert.deepEqual(validate(demo), demo)
assert.deepEqual(dimensions('9:16', 1080), [1080, 1920])
assert.deepEqual(dimensions('16:9', 720), [1280, 720])
assert.deepEqual(dimensions('1:1', 1080), [1080, 1080])
const parsed = parse('Tokyo, train, January\nKyoto, car\nTokyo, 12', 'en')
assert.deepEqual(
  parsed.rows.map((s) => s.month),
  [1, 1, 12],
)
assert.deepEqual(
  parsed.rows.map((s) => s.mode),
  ['Train', 'Car', 'Plane'],
)
assert.equal(parse('España | avión | marzo\nItaly | barco | 5', 'es').rows[1].mode, 'Boat')
assert.equal(parse('New York, X, 10\nParis, Texas, 11', 'en').rows[0].mode, 'Car')
assert.equal(parse('London\n!?!', 'en').error, 2)
assert.equal(parse('Oslo\n'.repeat(501), 'en').error, -1)
const custom = { ...demo, stops: parsed.rows, duration: 59.5 }
for (const invalid of [
  { stops: null },
  { stops: [{ ...parsed.rows[0], lat: 91 }] },
  { year: 1.2 },
  { version: 2 },
  { duration: 0 },
  { duration: 181 },
  { ratio: '4:3' },
  { stops: [{ ...parsed.rows[0], mode: 'Teleport' }] },
]) {
  assert.throws(() => validate({ ...custom, ...invalid }))
}
const plan = makePlan(custom)
assert.equal(plan.unique, 2)
assert.equal(plan.legs.length, 2)
assert.equal(plan.countries.length, 1)
assert.ok(Math.abs(plan.total - km(...parsed.rows) * 2) < 1e-6)
assert.equal(plan.sample(0).km, 0)
assert.equal(plan.sample(custom.duration).km, plan.total)
assert.equal(makePlan(make('es')).total, 0)
assert.ok(Math.abs(km({ lat: 0, lon: 0 }, { lat: 0, lon: 1 }) - 111.319490793) < 1e-6)
let last = 0
for (let j = 0; j <= 1785; j++) {
  const state = plan.sample(j / 30)
  assert.ok(state.km >= last && state.km <= plan.total)
  last = state.km
}
for (const [a, b] of [
  [179, -179],
  [0, 0],
  [0, 180],
]) {
  const stops = [a, b].map((lon) => ({ ...parsed.rows[0], lat: 0, lon }))
  const leg = makePlan({ ...custom, stops }).legs[0]
  assert.ok(leg.track.flat().every(Number.isFinite))
  assert.equal(leg.track.length, 113)
}
const example = validate(JSON.parse(read('examples/northbound.json')))
assert.equal(example.stops.length, 6)
assert.deepEqual([...new Set(example.stops.slice(0, -1).map((s) => s.mode))].sort(), [
  'Boat',
  'Car',
  'Plane',
  'Train',
])
const built = read('index.html')
assert.doesNotMatch(built, /<script[^>]+src=|<link rel="stylesheet"/i)
for (const [i, match] of [...built.matchAll(/<script>([\s\S]*?)<\/script>/g)].entries())
  new vm.Script(match[1], { filename: 'script-' + i })
assert.ok(built.includes('data:image/jpeg;base64,'))
assert.ok(built.includes('data:audio/mp4;base64,'))
console.log('Project parsing, validation, route calculations and bundle checks passed.')
