import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

// Use the installed map's search modules with Mika's existing Photon response.
const source = pathToFileURL(path.resolve('src') + path.sep);
const { selectQualifiedFeature, selectPhotonFeature, normalizeToponym } = await import(
  new URL('keylessGeocoder.js', source)
);
const { query, features } = JSON.parse(readFileSync(0, 'utf8'));
const match =
  selectQualifiedFeature(features, query) ||
  selectPhotonFeature(features, normalizeToponym(query.split(',')[0]), { allowContains: true });
process.stdout.write(JSON.stringify(features.indexOf(match)));
