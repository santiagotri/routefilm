/* Offline names and coordinates adapted from GeoNames (https://www.geonames.org/).
   CC BY 4.0, https://creativecommons.org/licenses/by/4.0/. Rebuild with generate.py. */
(function (global) {
  'use strict';
  const digits = __DIGITS__;
  const regions = __REGIONS__;
  const countries = __COUNTRIES__;
  const data = __CITIES__;
  const language = lang => String(lang).toLowerCase().startsWith('en') ? 2 : 1;
  const lookup = new Map(countries.map(c => [c[0], c]));
  const country = (code, lang = 'es') => lookup.get(String(code).toUpperCase())?.[language(lang)] || String(code);
  const fold = text => String(text).toLowerCase().normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/ł/g, 'l')
    .replace(/ø/g, 'o').replace(/đ/g, 'd').replace(/[^\p{L}\p{N}]+/gu, '');
  const countryKeys = countries.map(c => Array.from(new Set([c[1], c[2], c[0], ...c.slice(7)].map(fold))));
  function countryResult(row, index) {
    return {name: row[index], country: row[index], iso: row[0], lat: row[3], lon: row[4],
      region: row[index + 4], kind: 'country'};
  }
  function getCountries(lang = 'es') {
    const l = language(lang);
    const compare = new Intl.Collator(l === 2 ? 'en' : 'es', {sensitivity: 'base'}).compare;
    return countries.map(c => countryResult(c, l)).sort((a, b) => compare(a.name, b.name));
  }
  const digitValues = new Uint8Array(128);
  for (let i = 0; i < digits.length; ++i) digitValues[digits.charCodeAt(i)] = i;
  function unpack(row, pos, size) {
    let value = 0;
    for (let i = size - 1; i >= 0; --i) value = value * 81 + digitValues[row.charCodeAt(pos + i)];
    return value;
  }
  function cityResult(row, index) {
    const [iso, es, en] = regions[unpack(row, 0, 2)];
    const names = row.slice(10).split('|');
    return {name: names[index-1] || names[0], country: lookup.get(iso)?.[index] || iso, iso,
      lat: (unpack(row, 2, 4)-9000000) / 1e5, lon: (unpack(row, 6, 4)-18000000) / 1e5,
      region: (index === 2 && en) || es, kind:'city'};
  }
  // Defer the compact prefix index until a search actually needs it. Values
  // are row offsets, so results are decoded only for the displayed matches.
  const buckets = new Map();
  let records;
  function buildIndex() {
    records = data.split('~');
    for (let id = 0; id < records.length; ++id) {
      const text = records[id].slice(10);
      const forms = text.includes('|') ? text.split('|') : [text];
      let previous = '';
      for (const name of forms) {
        if (!name) continue;
        const key = fold(name);
        if (!key || key === previous) continue;
        const head = key.slice(0, 2);
        let b = buckets.get(head);
        if (!b) buckets.set(head, b = []);
        b.push(id, key);
        previous = key;
      }
    }
  }
  function search(text, limit = 8, lang = 'es') {
    const raw = String(text ?? '').trim();
    const count = Math.max(0, Math.min(1000, Math.trunc(Number(limit) || 0)));
    const index = language(lang);
    if (!raw || !count) return [];
    if (!records) buildIndex();
    let [query, ...scope] = raw.split(/\s*,\s*/).map(fold);
    if (!query) return [];
    const scopeKey = scope.filter(Boolean).join('');
    const matches = [], ids = new Set();
    countries.forEach((c, i) => {
      if (scopeKey) return;
      const keys = countryKeys[i];
      if (keys.includes(query)) matches.push([0,i,c]);
      else if (keys.slice(0,2).some(key => key.startsWith(query))) matches.push([3,i,c]);
      else if (query.length > 2 && keys.some(key => key.startsWith(query))) matches.push([5,i,c]);
    });
    const lists = query.length > 1 ? [buckets.get(query.slice(0,2)) || []] :
      Array.from(buckets, ([k,b]) => k.startsWith(query) ? b : null).filter(Boolean);
    for (const list of lists) {
      let partial = 0;
      for (let i = 0; i < list.length; i += 2) {
        const key = list[i+1], id = list[i];
        if (!key.startsWith(query)) continue;
        if (scopeKey) {
          const [iso, es, en] = regions[unpack(records[id],0,2)];
          const c = lookup.get(iso);
          if (![iso, es, en, ...(c ? [c[1], c[2], ...c.slice(7)] : [])]
            .some(v => v && fold(v).startsWith(scopeKey))) continue;
        }
        if (key === query) matches.push([1,id,null]);
        else if (partial++ < count) matches.push([4,id,null]);
        else continue;
        if (query.length === 1 && partial >= count) break;
      }
    }
    matches.sort((a,b) => a[0]-b[0] || a[1]-b[1]);
    const results = [];
    for (const [,id,c] of matches) {
      if (!c && ids.has(id)) continue;
      if (!c) ids.add(id);
      results.push(c ? countryResult(c,index) : cityResult(records[id],index));
      if (results.length >= count) break;
    }
    if (!results.length && scopeKey) return search(fold(raw), count, lang);
    if (!results.length && !scopeKey) {
      const parts = raw.split(/\s+/);
      for (let pos = parts.length - 1; pos > 0; --pos) {
        const suffix = fold(parts.slice(pos).join(' '));
        if (countryKeys.some(k => k.includes(suffix)))
          return search(parts.slice(0, pos).join(' ') + ',' + suffix, count, lang);
      }
    }
    return results;
  }
  global.Places = {country, countries:getCountries(), getCountries, search};
})(window);
