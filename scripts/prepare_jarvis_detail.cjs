// Restore the original coastline vertices for the magnified WebGL globe.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const sourcePath = path.join(root, 'downloaded/Jarvis/ne_110m_coastline.geojson');
const assetPath = path.join(root, 'web/assets/jarvis');
const source = fs.readFileSync(sourcePath);
const { source: metadata } = JSON.parse(
  fs.readFileSync(path.join(assetPath, 'earth-coastlines.json'), 'utf8'),
);
if (crypto.createHash('sha256').update(source).digest('hex') !== metadata.sourceSha256)
  throw new Error('The downloaded coastline source does not match the recorded SHA-256.');

const coordinates = JSON.parse(source).features.flatMap(({ geometry }) => {
  if (geometry.type === 'LineString') return [geometry.coordinates];
  if (geometry.type === 'MultiLineString') return geometry.coordinates;
  throw new Error('Unsupported coastline geometry.');
});
const data = {
  type: 'MultiLineString',
  coordinates: coordinates.map((line) =>
    line.map((point) => point.map((value) => Number(value.toFixed(5)))),
  ),
  source: {
    ...metadata,
    processing:
      'Removed feature properties. Preserved all original coastline vertices without simplification. ' +
      'Rounded longitude/latitude to five decimal places.',
  },
};
fs.writeFileSync(path.join(assetPath, 'earth-coastlines-detail.json'), JSON.stringify(data) + '\n');
console.log(
  `Prepared ${coordinates.length} coastlines with ${coordinates.reduce((sum, line) => sum + line.length, 0)} points.`,
);
