# Jarvis map data

`earth-coastlines.json` contains simplified coastline outlines rendered on the inner sphere of the Jarvis system avatar. Data loads once when the avatar is first selected and is converted to unit-sphere points. The continents and fine wireframe share Earth’s orientation based on the computer clock. Front outlines are bright and rear outlines subdued; lines split by depth when crossing the sphere's edge. If loading fails, the original wireframe sphere remains available.

- Source: [Natural Earth – 1:110m Coastline](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-coastline/).
- License: [public domain](https://www.naturalearthdata.com/about/terms-of-use/), without mandatory attribution. Data may be modified and redistributed.
- Downloaded: November 20, 2026. The exact URL and SHA-256 of the original file are in `source`.
- Format: GeoJSON `MultiLineString` geometry with additional `source` metadata. Each point is a `[longitude, latitude]` pair in degrees.
- Contents: 134 lines, 2,797 points, approximately 47.5 kB. These are mainland and island coastlines, without national borders.
- Modifications: removed individual feature properties, Ramer–Douglas–Peucker simplification on the unit sphere with a chord tolerance of 0.0035, coordinates rounded to three decimal places and adjacent duplicates removed.

`earth-coastlines-detail.json` preserves all 5,128 points of the original 134 lines without geometric simplification; coordinates are rounded to five decimal places. It occupies approximately 106.6 kB and shares the same source and license. Generate it with `node scripts/prepare_jarvis_detail.cjs`, which verifies the original file's SHA-256 before processing.

WebGL loads the detailed map once during initial setup and stores both geometries in separate static GPU buffers. It switches to the detailed map at an Earth diameter of at least 240 physical pixels and returns to the simple map below 200 pixels. Actual size after zooming and display pixel density determine the choice. Switching neither recalculates points nor uploads geometry again. The detailed buffer adds approximately 312 KiB. After graphics-context restoration, both geometries upload again from the already loaded data. Canvas 2D does not load the detailed file and retains the simple map, which also remains available if detail loading fails.

The original GeoJSON is stored at the ignored path `downloaded/Jarvis/ne_110m_coastline.geojson`. Only the prepared JSON files here belong in the distributed application; they require no internet at runtime. These maps are intended for a decorative globe, not precise cartography.

## National borders

`earth-borders.json` contains 333 land borders and 3,108 points from [Natural Earth 1:110m Admin 0](https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-admin-0-boundary-lines/).
From 2× zoom, WebGL loads the file once and prepares one static buffer. Borders appear on the near
hemisphere and keep their line width at higher zoom levels.

To regenerate the data, download the [original GeoJSON](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_110m_admin_0_boundary_lines_land.geojson)
into `downloaded/Jarvis/` and run `node scripts/prepare_jarvis_borders.cjs`. The script strips
line properties, rounds coordinates to five decimal places and records the input SHA-256.

## Country names

`earth-countries.json` contains 242 country and territory names from [Natural Earth 1:50m Admin 0 Countries](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/).
The file uses the source’s `LABEL_X` and `LABEL_Y` coordinates, `LABELRANK` priority and a
two-letter code for names localized to the interface language. Territories without a translation use
the source name. The data is in the public domain.

Download the [original GeoJSON](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_admin_0_countries.geojson)
into `downloaded/Jarvis/` and run `node scripts/prepare_jarvis_countries.cjs` to regenerate the
file. The output contains the input SHA-256 and coordinates rounded to five decimal places.

## Capital cities

`earth-capitals.json` contains 247 markers for capitals of countries and selected territories
from [GeoNames](https://www.geonames.org/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
It joins city and country data by country code, selects capitals, rounds coordinates to five decimal
places and stores zero placeholders for missing numbers as missing values. It includes country
records without capitals and prioritizes the GeoNames country record’s capital where several exist.
The file contains the SHA-256 of both input files.

Download [cities15000.zip](https://download.geonames.org/export/dump/cities15000.zip) and
[countryInfo.txt](https://download.geonames.org/export/dump/countryInfo.txt) into `downloaded/Jarvis/`
and run `.\.venv\Scripts\python.exe scripts/prepare_jarvis_capitals.py`. The script uses the
`PPLC` code and falls back to an unambiguous match for the capital named in the country list.
Additional capitals documented by official sources appear in `data/jarvis-capital-supplements.json`.

## Magnetic field lines

`earth-magnetic-field.json` stores 48 precomputed main geomagnetic field lines for epoch 2026.0
using [IGRF-14 coefficients](https://www.ncei.noaa.gov/products/international-geomagnetic-reference-field).
The curves use Earth coordinates and extend up to roughly 8,000 km above the surface. They show
selected field lines near Earth. Solar wind effects and the distant magnetotail are outside the model.

The bundled file is approximately 48 kB, with 877 points and 853 segments. When enabled at a suitable
zoom, WebGL uploads one static buffer (roughly 55 kB) and draws the geometry in one call. Canvas 2D
projects the same points and draws them with one stroke. Field lines are calculated during file
preparation. Download the [text coefficients](https://www.ngdc.noaa.gov/IAGA/vmod/coeffs/igrf14coeffs.txt)
to `downloaded/Jarvis/igrf14coeffs.txt` and run `.\.venv\Scripts\python.exe scripts/prepare_jarvis_magnetic_field.py`.

## Stars and body positions

`bright-stars.json` contains the 512 brightest entries in the [Yale Bright Star Catalog, fifth
edition, archived by NASA HEASARC](https://heasarc.gsfc.nasa.gov/W3Browse/all/bsc5p.html).
It stores J2000 right ascension and declination in degrees, visual magnitude, and the source URL
and SHA-256. The file is approximately 12 kB. Download the [HEASARC table](https://heasarc.gsfc.nasa.gov/FTP/heasarc/dbase/tdat_files/heasarc_bsc5p.tdat.gz)
to `downloaded/Jarvis/heasarc_bsc5p.tdat.gz` and run `node scripts/prepare_jarvis_stars.cjs`.

[Astronomy Engine 2.1.19](https://www.npmjs.com/package/astronomy-engine/v/2.1.19) calculates planet
and Moon positions. The bundled [browser file](https://cdn.jsdelivr.net/npm/astronomy-engine@2.1.19/astronomy.browser.min.js)
includes its MIT license. Body and star coordinates are converted to the J2000 ecliptic frame.
Base orbit samples update daily. Body positions and orbit samples close to Earth update once
a minute. Earth orientation uses [Greenwich sidereal time](https://aa.usno.navy.mil/data/siderealtime)
and conversion from the local horizon to the J2000 ecliptic frame, including axial tilt and its slow changes.

The perspective view converts distances and mean radii to the globe’s scale. Planetary radii come
from [NASA JPL physical data](https://ssd.jpl.nasa.gov/planets/phys_par.html). Solar and lunar radii
come from [NASA Sun facts](https://science.nasa.gov/sun/facts/) and [NASA Moon data](https://science.nasa.gov/moon/by-the-numbers/).

## Earth satellites

When the Earth view is enabled, Jarvis downloads the [CelesTrak orbital elements for active
satellites](https://celestrak.org/NORAD/elements/) via the local server. The server requests
compressed CSV, saves the needed fields to `.local/jarvis-satellites.json.gz` and attempts
refreshes at most once every two hours under [CelesTrak’s usage policy](https://celestrak.org/usage-policy.php).
During an outage it can use a copy up to seven days old. Coverage of every operational satellite
is not guaranteed.

An HTTP redirect or 4xx response stops downloads until the application restarts and logs the reason.

Jarvis groups orbits by estimated minimum and maximum altitude above the surface. LEO ends at
2,000 km, MEO spans 2,000–35,586 km, and GEO denotes the geosynchronous band at
35,586–35,986 km. GEO includes inclined orbits. Elongated orbits crossing band limits are omitted.
[ESA orbit classification](https://sdup.esoc.esa.int/discosweb/statistics/).

A web worker calculates positions every two seconds with SGP4/SDP4 via
[satellite.js 6.0.2](https://www.npmjs.com/package/satellite.js/v/6.0.2). The bundled
`web/vendor/satellite.min.js` corresponds to `dist/satellite.min.js` from the package.
WebGL and Canvas 2D interpolate between samples. [MIT license](../../vendor/satellite.LICENSE.md).
