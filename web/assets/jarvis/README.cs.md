# Mapová data pro Jarvis

`earth-coastlines.json` obsahuje zjednodušené obrysy pobřeží, které se vykreslují na vnitřní kouli systémového avatara Jarvis. Data se načtou jednou při prvním výběru avatara a převedou na body jednotkové koule. Kontinenty i jemná drátěná síť sdílejí orientaci Země odpovídající času počítače. Přední strana má jasné obrysy, zadní tlumené; linie se při přechodu přes okraj koule rozdělují podle hloubky. Pokud data nelze načíst, zůstává dostupná původní drátěná koule.

- Zdroj: [Natural Earth – 1:110m Coastline](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-coastline/).
- Licence: [public domain](https://www.naturalearthdata.com/about/terms-of-use/), bez povinného uvedení autorů. Data lze upravovat a distribuovat.
- Staženo: 20. listopadu 2026. Přesná adresa a SHA-256 původního souboru jsou v položce `source`.
- Formát: geometrie GeoJSON `MultiLineString` s doplňujícími metadaty `source`. Každý bod je dvojice `[zeměpisná délka, zeměpisná šířka]` ve stupních.
- Obsah: 134 linií, 2 797 bodů, přibližně 47,5 kB. Jde o pobřeží pevniny a ostrovů, bez státních hranic.
- Úpravy: odstraněné vlastnosti jednotlivých prvků, zjednodušení metodou Ramer–Douglas–Peucker na jednotkové kouli s tolerancí tětivy 0,0035, zaokrouhlení souřadnic na tři desetinná místa a odstranění sousedních duplicit.

`earth-coastlines-detail.json` zachovává všech 5 128 bodů původních 134 linií bez geometrického zjednodušení; souřadnice jsou zaokrouhlené na pět desetinných míst. Má přibližně 106,6 kB a stejný zdroj i licenci. Vygeneruje jej `node scripts/prepare_jarvis_detail.cjs`, který před zpracováním ověří SHA-256 původního souboru.

WebGL načte podrobnou mapu jednou při první inicializaci a uloží obě geometrie do samostatných statických GPU bufferů. Při průměru Země alespoň 240 fyzických pixelů přepne na podrobnou mapu; pod 200 pixely se vrátí k jednoduché. Rozhoduje skutečná velikost po přiblížení a hustota pixelů displeje. Přepnutí nepřepočítává body ani znovu nenahrává geometrii. Podrobný buffer přidává přibližně 312 KiB. Po obnovení grafického kontextu se obě geometrie znovu nahrají z již načtených dat. Canvas 2D podrobný soubor nenačítá a ponechává jednoduchou mapu; ta zůstává dostupná i při chybě načtení detailů.

Původní GeoJSON je uložený v ignorovaném adresáři `downloaded/Jarvis/ne_110m_coastline.geojson`. Do distribuované aplikace patří pouze zdejší připravené JSON soubory, které nevyžadují internet při běhu aplikace. Mapy jsou určené pro dekorativní glóbus, nikoli pro přesnou kartografii.

## Hranice států

`earth-borders.json` obsahuje 333 pozemních hranic s celkem 3 108 body z [Natural Earth 1:110m Admin 0](https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-admin-0-boundary-lines/). Při prvním skládání pohledu od přiblížení 2× se soubor načte a WebGL připraví jediný statický buffer. Hranice se vykreslují na přivrácené polokouli a jejich tloušťka se při dalším zvětšování nemění.

Při obnově stáhni [původní GeoJSON](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_110m_admin_0_boundary_lines_land.geojson) do `downloaded/Jarvis/` a spusť `node scripts/prepare_jarvis_borders.cjs`. Skript odstraní vlastnosti jednotlivých linií, zaokrouhlí souřadnice na pět desetinných míst a zapíše SHA-256 vstupu.

## Názvy států

`earth-countries.json` obsahuje 242 názvů států a území z [Natural Earth 1:50m Admin 0 Countries](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/). Soubor přebírá kartografické souřadnice `LABEL_X` a `LABEL_Y`, prioritu `LABELRANK` a dvoupísmenný kód pro zobrazení přeloženého názvu v jazyce rozhraní. Pro území bez překladu použije název ze zdroje. Data jsou ve veřejné doméně.

Při obnově stáhni [původní GeoJSON](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_admin_0_countries.geojson) do `downloaded/Jarvis/` a spusť `node scripts/prepare_jarvis_countries.cjs`. Výstup obsahuje SHA-256 vstupu a souřadnice zaokrouhlené na pět desetinných míst.

## Hlavní města

`earth-capitals.json` obsahuje 247 značek hlavních měst států a vybraných území. Data pocházejí z [GeoNames](https://www.geonames.org/) pod licencí [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Soubor spojuje údaje o městech a státech podle kódu země, vybírá hlavní města, zaokrouhluje souřadnice na pět desetinných míst a nuly v nevyplněných číselných údajích ukládá jako chybějící hodnoty. Pro detail státu obsahuje i záznamy bez hlavního města a u států s více hlavními městy upřednostňuje hlavní město uvedené v přehledu států GeoNames. Obsahuje SHA-256 obou vstupních souborů.

Při obnově stáhni [cities15000.zip](https://download.geonames.org/export/dump/cities15000.zip) a [countryInfo.txt](https://download.geonames.org/export/dump/countryInfo.txt) do `downloaded/Jarvis/` a spusť `.\.venv\Scripts\python.exe scripts/prepare_jarvis_capitals.py`. Výběr používá kód `PPLC` a pro země bez něj jednoznačnou shodu s názvem hlavního města v přehledu států. Další hlavní města doložená oficiálními zdroji jsou uvedená v `data/jarvis-capital-supplements.json`.

## Magnetické siločáry

`earth-magnetic-field.json` obsahuje 48 předpočítaných siločar hlavního magnetického pole pro epochu 2026.0 z [koeficientů modelu IGRF‑14](https://www.ncei.noaa.gov/products/international-geomagnetic-reference-field). Křivky jsou navázané na souřadnice Země a sahají do přibližně 8 000 km nad povrch. Jde o výběr křivek pro blízké okolí Země. Změny vlivem slunečního větru a vzdálený magnetický ohon jsou mimo tento model.

Soubor má přibližně 48 kB, 877 bodů a 853 úseček. Při zapnutí a vhodném přiblížení WebGL nahraje jeden statický buffer (přibližně 55 kB) a vykresluje geometrii jedním voláním. Canvas 2D promítá stejné body a kreslí je jediným tahem. Magnetické pole se počítá při přípravě souboru. Při obnově stáhni [textové koeficienty](https://www.ngdc.noaa.gov/IAGA/vmod/coeffs/igrf14coeffs.txt) do `downloaded/Jarvis/igrf14coeffs.txt` a spusť `.\.venv\Scripts\python.exe scripts/prepare_jarvis_magnetic_field.py`.

## Hvězdy a polohy těles

`bright-stars.json` obsahuje 512 nejjasnějších položek z [Yale Bright Star Catalog, 5. vydání, archiv NASA HEASARC](https://heasarc.gsfc.nasa.gov/W3Browse/all/bsc5p.html). Uchovává rektascenzi a deklinaci J2000 ve stupních a vizuální magnitudu. Soubor má přibližně 12 kB a obsahuje adresu i SHA-256 zdrojového souboru. Při obnově stáhni [tabulku HEASARC](https://heasarc.gsfc.nasa.gov/FTP/heasarc/dbase/tdat_files/heasarc_bsc5p.tdat.gz) do `downloaded/Jarvis/heasarc_bsc5p.tdat.gz` a spusť `node scripts/prepare_jarvis_stars.cjs`.

Polohy planet a Měsíce počítá [Astronomy Engine 2.1.19](https://www.npmjs.com/package/astronomy-engine/v/2.1.19). Přibalený [prohlížečový soubor](https://cdn.jsdelivr.net/npm/astronomy-engine@2.1.19/astronomy.browser.min.js) je pod licencí MIT, která je uvedená přímo v souboru. Souřadnice těles i hvězd se převádějí do ekliptiky J2000. Základní vzorky drah se počítají jednou za den. Polohy těles a vzorky dráhy v bezprostředním okolí Země se aktualizují jednou za minutu. Orientaci mapy Země určuje [greenwichský hvězdný čas](https://aa.usno.navy.mil/data/siderealtime) a převod místního obzoru na ekliptiku J2000, který zahrnuje sklon osy a její pomalé změny.

Perspektivní zobrazení převádí vzdálenosti a střední poloměry těles na měřítko glóbu. Střední poloměry planet vycházejí z [fyzikálních údajů NASA JPL](https://ssd.jpl.nasa.gov/planets/phys_par.html). Poloměry Slunce a Měsíce vycházejí z [údajů NASA o Slunci](https://science.nasa.gov/sun/facts/) a [údajů NASA o Měsíci](https://science.nasa.gov/moon/by-the-numbers/).

## Družice Země

Jarvis po zapnutí pohledu od Země stáhne přes místní server [orbitální prvky skupiny aktivních družic CelesTrak](https://celestrak.org/NORAD/elements/). Server žádá komprimované CSV, uloží potřebné údaje do `.local/jarvis-satellites.json.gz` a pokusí se o obnovu nejvýše jednou za dvě hodiny podle [pravidel CelesTrak](https://celestrak.org/usage-policy.php). Při výpadku může použít až sedm dní starou místní kopii. Není zaručeno, že zdroj pokrývá všechny funkční družice.

Při přesměrování nebo chybě HTTP 4xx server zastaví další stahování do příštího spuštění aplikace a zapíše důvod do diagnostiky.

Jarvis třídí dráhy podle odhadované nejmenší a největší výšky nad povrchem. LEO končí ve 2 000 km, MEO leží mezi 2 000 a 35 586 km a GEO označuje geosynchronní výškové pásmo 35 586–35 986 km. Pásmo GEO zahrnuje i nakloněné dráhy. Protáhlé dráhy překračující hranice pásem se vynechávají. [Klasifikace drah ESA](https://sdup.esoc.esa.int/discosweb/statistics/).

Polohy počítá webový pracovní proces každé dvě sekundy metodou SGP4/SDP4 pomocí [satellite.js 6.0.2](https://www.npmjs.com/package/satellite.js/v/6.0.2). Přibalený soubor `web/vendor/satellite.min.js` odpovídá souboru `dist/satellite.min.js` z balíčku. [Licence MIT](../../vendor/satellite.LICENSE.md). WebGL i Canvas 2D mezi vzorky průběžně interpolují polohy.
