const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const filename = 'ne_110m_admin_0_boundary_lines_land.geojson';
const input = fs.readFileSync(path.join(root, 'downloaded/Jarvis', filename));
const coordinates = JSON.parse(input).features.flatMap(({ geometry }) => {
  if (geometry.type === 'LineString') return [geometry.coordinates];
  if (geometry.type === 'MultiLineString') return geometry.coordinates;
  throw new Error('Unsupported land boundary geometry.');
});
const data = {
  type: 'MultiLineString',
  coordinates: coordinates.map((line) =>
    line.map(([longitude, latitude]) => [
      Number(longitude.toFixed(5)),
      Number(latitude.toFixed(5)),
    ]),
  ),
  source: {
    name: 'Natural Earth 1:110m Admin 0 land boundary lines',
    url:
      'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/' + filename,
    license: 'Public domain',
    sourceSha256: createHash('sha256').update(input).digest('hex'),
  },
};
fs.writeFileSync(
  path.join(root, 'web/assets/jarvis/earth-borders.json'),
  JSON.stringify(data) + '\n',
);
console.log(`Prepared ${coordinates.length} boundary lines.`);
