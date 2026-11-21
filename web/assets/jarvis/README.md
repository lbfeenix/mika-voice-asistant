# Jarvis map data

`earth-coastlines.json` contains simplified coastline outlines rendered on the inner sphere of the Jarvis system avatar. Data loads once when the avatar is first selected and is converted to unit-sphere points. Continents and the fine wireframe rotate together on all three axes. Front outlines are bright and rear outlines subdued; lines split by depth when crossing the sphere's edge. If loading fails, the original wireframe sphere remains available.

- Source: [Natural Earth – 1:110m Coastline](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-coastline/).
- License: [public domain](https://www.naturalearthdata.com/about/terms-of-use/), without mandatory attribution. Data may be modified and redistributed.
- Downloaded: November 20, 2026. The exact URL and SHA-256 of the original file are in `source`.
- Format: GeoJSON `MultiLineString` geometry with additional `source` metadata. Each point is a `[longitude, latitude]` pair in degrees.
- Contents: 134 lines, 2,797 points, approximately 47.5 kB. These are mainland and island coastlines, without national borders.
- Modifications: removed individual feature properties, Ramer–Douglas–Peucker simplification on the unit sphere with a chord tolerance of 0.0035, coordinates rounded to three decimal places and adjacent duplicates removed.

`earth-coastlines-detail.json` preserves all 5,128 points of the original 134 lines without geometric simplification; coordinates are rounded to five decimal places. It occupies approximately 106.6 kB and shares the same source and license. Generate it with `node scripts/prepare_jarvis_detail.cjs`, which verifies the original file's SHA-256 before processing.

WebGL loads the detailed map once during initial setup and stores both geometries in separate static GPU buffers. It switches to the detailed map at an Earth diameter of at least 240 physical pixels and returns to the simple map below 200 pixels. Actual size after zooming and display pixel density determine the choice. Switching neither recalculates points nor uploads geometry again. The detailed buffer adds approximately 312 KiB. After graphics-context restoration, both geometries upload again from the already loaded data. Canvas 2D does not load the detailed file and retains the simple map, which also remains available if detail loading fails.

The original GeoJSON is stored at the ignored path `downloaded/Jarvis/ne_110m_coastline.geojson`. Only the prepared JSON files here belong in the distributed application; they require no internet at runtime. These maps are intended for a decorative globe, not precise cartography.
