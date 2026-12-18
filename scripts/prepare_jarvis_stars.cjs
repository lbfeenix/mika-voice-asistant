const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const { gunzipSync } = require('node:zlib');

const source = 'https://heasarc.gsfc.nasa.gov/FTP/heasarc/dbase/tdat_files/heasarc_bsc5p.tdat.gz';
const input = readFileSync(process.argv[2] || 'downloaded/Jarvis/heasarc_bsc5p.tdat.gz');
const catalog = gunzipSync(input).toString('utf8');
const columns = catalog
  .match(/^line\[1\] = (.+)$/m)[1]
  .trim()
  .split(/\s+/);
const fields = ['ra', 'dec', 'vmag'].map((column) => columns.indexOf(column));
if (fields.includes(-1)) throw new Error('The HEASARC star catalog is missing required columns.');
const stars = catalog
  .split('<DATA>')[1]
  .split('<END>')[0]
  .trim()
  .split(/\r?\n/)
  .map((line) => {
    const values = line.split('|');
    return fields.map((index) => parseFloat(values[index]));
  })
  .filter(
    ([ra, dec, magnitude]) =>
      ra >= 0 && ra < 360 && Math.abs(dec) <= 90 && Number.isFinite(magnitude),
  )
  .sort((a, b) => a[2] - b[2])
  .slice(0, 512)
  .map((row) => row.map((value) => Number(value.toFixed(5))));
if (stars.length !== 512) throw new Error('The HEASARC star catalog is incomplete.');

const metadata = {
  url: source,
  sha256: createHash('sha256').update(input).digest('hex'),
  frame: 'J2000',
  columns: ['rightAscensionDegrees', 'declinationDegrees', 'visualMagnitude'],
};
writeFileSync(
  'web/assets/jarvis/bright-stars.json',
  JSON.stringify({ source: metadata, stars }) + '\n',
);
