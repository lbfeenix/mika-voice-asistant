# Mapová data pro Jarvis

`earth-coastlines.json` obsahuje zjednodušené obrysy pobřeží, které se vykreslují na vnitřní kouli systémového avatara Jarvis. Data se načtou jednou při prvním výběru avatara a převedou na body jednotkové koule. Kontinenty i jemná drátěná síť se společně otáčejí ve všech třech osách. Přední strana má jasné obrysy, zadní tlumené; linie se při přechodu přes okraj koule rozdělují podle hloubky. Pokud data nelze načíst, zůstává dostupná původní drátěná koule.

- Zdroj: [Natural Earth – 1:110m Coastline](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-coastline/).
- Licence: [public domain](https://www.naturalearthdata.com/about/terms-of-use/), bez povinného uvedení autorů. Data lze upravovat a distribuovat.
- Staženo: 20. listopadu 2026. Přesná adresa a SHA-256 původního souboru jsou v položce `source`.
- Formát: geometrie GeoJSON `MultiLineString` s doplňujícími metadaty `source`. Každý bod je dvojice `[zeměpisná délka, zeměpisná šířka]` ve stupních.
- Obsah: 134 linií, 2 797 bodů, přibližně 47,5 kB. Jde o pobřeží pevniny a ostrovů, bez státních hranic.
- Úpravy: odstraněné vlastnosti jednotlivých prvků, zjednodušení metodou Ramer–Douglas–Peucker na jednotkové kouli s tolerancí tětivy 0,0035, zaokrouhlení souřadnic na tři desetinná místa a odstranění sousedních duplicit.

`earth-coastlines-detail.json` zachovává všech 5 128 bodů původních 134 linií bez geometrického zjednodušení; souřadnice jsou zaokrouhlené na pět desetinných míst. Má přibližně 106,6 kB a stejný zdroj i licenci. Vygeneruje jej `node scripts/prepare_jarvis_detail.cjs`, který před zpracováním ověří SHA-256 původního souboru.

WebGL načte podrobnou mapu jednou při první inicializaci a uloží obě geometrie do samostatných statických GPU bufferů. Při průměru Země alespoň 240 fyzických pixelů přepne na podrobnou mapu; pod 200 pixely se vrátí k jednoduché. Rozhoduje skutečná velikost po přiblížení a hustota pixelů displeje. Přepnutí nepřepočítává body ani znovu nenahrává geometrii. Podrobný buffer přidává přibližně 312 KiB. Po obnovení grafického kontextu se obě geometrie znovu nahrají z již načtených dat. Canvas 2D podrobný soubor nenačítá a ponechává jednoduchou mapu; ta zůstává dostupná i při chybě načtení detailů.

Původní GeoJSON je uložený v ignorovaném adresáři `downloaded/Jarvis/ne_110m_coastline.geojson`. Do distribuované aplikace patří pouze zdejší připravené JSON soubory, které nevyžadují internet při běhu aplikace. Mapy jsou určené pro dekorativní glóbus, nikoli pro přesnou kartografii.
