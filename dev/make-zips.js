// Turns the GeoNames postal code list (https://download.geonames.org/export/zip/US.zip, CC BY 4.0) into Roost's zips.txt.
const fs = require('fs'), zlib = require('zlib'), path = require('path');
const rows = require('./zip-list')();
const seen = new Map(), odd = { twice: 0, noPlace: 0, military: 0 }; const samples = [];
for (const [, zip, name, , state, , , , , lat, lon] of rows) {
  if (['AA', 'AE', 'AP'].includes(state) || /^(APO|FPO|DPO)\b/.test(name)) { odd.military++; if (samples.length < 4) samples.push([zip, name, state, lat, lon].join(',')); continue; }
  if (!/^\d{5}$/.test(zip) || !name || !state || !Number(lat) || !Number(lon)) { odd.noPlace++; samples.push([zip, name, state, lat, lon].join(',')); continue; }
  if (seen.has(zip)) { odd.twice++; continue; }
  seen.set(zip, `${zip}|${name.trim()}|${state}|${(+lat).toFixed(2)}|${(+lon).toFixed(2)}`);
}
const text = [...seen.keys()].sort().map((z) => seen.get(z)).join('\n') + '\n';
if (/\|.*\|.*\|.*\|.*\|/.test(text)) throw new Error('a name contains the separator');
fs.writeFileSync(path.join(__dirname, '../public/zips.txt'), text);
console.log('codes kept', seen.size, '| left out:', JSON.stringify(odd), '| e.g.', samples.slice(0, 6).join(' ; '));
console.log('states and territories:', [...new Set([...seen.values()].map((l) => l.split('|')[2]))].sort().join(' '));
console.log(`size ${(text.length / 1024).toFixed(0)} KB, travels as ${(zlib.gzipSync(text).length / 1024).toFixed(0)} KB (gzip) or ${(zlib.brotliCompressSync(text, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }).length / 1024).toFixed(0)} KB (brotli)`);
for (const z of ['98052', '02134', '10001', '99501', '96813']) console.log('  ', seen.get(z));
