const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { createNameComparator } = require('../web/library-order.mjs');

const root = path.resolve(__dirname, '..');
const filename = 'ne_50m_admin_0_countries.geojson';
const input = fs.readFileSync(path.join(root, 'downloaded/Jarvis', filename));
const countries = JSON.parse(input).features.map(({ properties }) => {
  const { NAME, ISO_A2_EH, LABEL_X, LABEL_Y, LABELRANK } = properties;
  if (
    !NAME ||
    !Number.isFinite(LABELRANK) ||
    !Number.isFinite(LABEL_X) ||
    !Number.isFinite(LABEL_Y) ||
    Math.abs(LABEL_X) > 180 ||
    Math.abs(LABEL_Y) > 90
  ) {
    throw new Error(`Invalid country label data: ${NAME}`);
  }
  return {
    name: NAME,
    region: /^[A-Z]{2}$/.test(ISO_A2_EH) ? ISO_A2_EH : undefined,
    longitude: Number(LABEL_X.toFixed(5)),
    latitude: Number(LABEL_Y.toFixed(5)),
    rank: LABELRANK,
  };
});

const compare = createNameComparator('en');
countries.sort((a, b) => compare(a.name, b.name));
const data = {
  source: {
    name: 'Natural Earth 1:50m Admin 0 countries',
    url:
      'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/' + filename,
    license: 'Public domain',
    sourceSha256: createHash('sha256').update(input).digest('hex'),
  },
  countries,
};

fs.writeFileSync(
  path.join(root, 'web/assets/jarvis/earth-countries.json'),
  JSON.stringify(data, null, 2) + '\n',
);
console.log(`Prepared ${countries.length} country labels.`);
