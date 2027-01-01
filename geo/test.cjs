/* Run with Node.js: node test.cjs */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync(__dirname + '/geo.js', 'utf8');
assert.ok(!/<\/script\s*>/i.test(src), 'The file must be safe to embed in a script tag.');
const sandbox = {window: {}};
vm.runInNewContext(src, sandbox);
const places = sandbox.window.Places;
assert.ok(places.countries.length >= 240);
assert.equal(new Set(places.countries.map(c => c.iso)).size, places.countries.length);
assert.equal(places.getCountries('en').length, places.countries.length);
for (const record of places.countries) {
  assert.equal(places.country(record.iso), record.name);
  assert.ok(Number.isFinite(record.lat) && Math.abs(record.lat) <= 90);
  assert.ok(Number.isFinite(record.lon) && Math.abs(record.lon) <= 180);
}
const checks = [
  ['España', 'ES', 'España', 'Spain', 'country'],
  ['Estados Unidos', 'US', 'Estados Unidos', 'United States', 'country'],
  ['México', 'MX', 'México', 'Mexico', 'country'],
  ['Japan', 'JP', 'Japón', 'Japan', 'country'],
  ['CDMX', 'MX', 'Ciudad de México', 'Mexico City'],
  ['Bogota', 'CO', 'Bogotá', 'Bogotá'],
  ['NYC', 'US', 'Nueva York', 'New York'],
  ['Roma', 'IT', 'Roma', 'Rome'],
  ['Florence', 'IT', 'Florencia', 'Florence'],
  ['Cartagena', 'CO', 'Cartagena', 'Cartagena'],
  ['Cartagena, Spain', 'ES', 'Cartagena', 'Cartagena'],
  ['PARIS', 'FR', 'París', 'Paris'],
  ['London', 'GB', 'Londres', 'London'],
  ['Praha', 'CZ', 'Praga', 'Prague'],
  ['Munich DE', 'DE', 'Múnich', 'Munich'],
  ['tokio', 'JP', 'Tokio', 'Tokyo']
];
for (const [query, code, es, en, kind = 'city'] of checks) {
  for (const [lang, label] of [['es', es], ['en', en]]) {
    const result = places.search(query, 1, lang);
    assert.equal(result.length, 1, query);
    assert.equal(result[0].iso, code, query);
    assert.equal(result[0].kind, kind, query);
    assert.equal(result[0].name, label, query);
    assert.equal(result[0].country, places.country(code, lang), query);
  }
}
assert.equal(places.search('Paris, Texas')[0].region, 'Texas');
assert.equal(places.search('Buenos Aires Argentina')[0].iso, 'AR');
assert.equal(places.search('London')[0].lat, places.search('UK')[0].lat);
assert.equal(places.search('London')[0].lon, places.search('UK')[0].lon);
assert.equal(places.search('  ').length, 0);
assert.equal(places.search('!?!').length, 0);
assert.equal(places.search('Berlin', 0).length, 0);
assert.equal(places.search('San', 5).length, 5);
console.log('Offline place search passed.');
