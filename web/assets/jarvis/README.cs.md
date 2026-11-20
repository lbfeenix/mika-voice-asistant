# Mapová data pro Jarvis

`earth-coastlines.json` obsahuje zjednodušené obrysy pobřeží, které se vykreslují na vnitřní kouli systémového avatara Jarvis. Data se načtou jednou při prvním výběru avatara a převedou na body jednotkové koule. Kontinenty i jemná drátěná síť se společně otáčejí ve všech třech osách. Přední strana má jasné obrysy, zadní tlumené; linie se při přechodu přes okraj koule rozdělují podle hloubky. Pokud data nelze načíst, zůstává dostupná původní drátěná koule.

- Zdroj: [Natural Earth – 1:110m Coastline](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-coastline/).
- Licence: [public domain](https://www.naturalearthdata.com/about/terms-of-use/), bez povinného uvedení autorů. Data lze upravovat a distribuovat.
- Staženo: 20. listopadu 2026. Přesná adresa a SHA-256 původního souboru jsou v položce `source`.
- Formát: geometrie GeoJSON `MultiLineString` s doplňujícími metadaty `source`. Každý bod je dvojice `[zeměpisná délka, zeměpisná šířka]` ve stupních.
- Obsah: 134 linií, 2 797 bodů, přibližně 47,5 kB. Jde o pobřeží pevniny a ostrovů, bez státních hranic.
- Úpravy: odstraněné vlastnosti jednotlivých prvků, zjednodušení metodou Ramer–Douglas–Peucker na jednotkové kouli s tolerancí tětivy 0,0035, zaokrouhlení souřadnic na tři desetinná místa a odstranění sousedních duplicit.

Původní GeoJSON je uložený v ignorovaném adresáři `downloaded/Jarvis/ne_110m_coastline.geojson`. Do distribuované aplikace patří pouze zdejší připravený JSON, který nevyžaduje internet při běhu aplikace. Zjednodušení je určené pro malý dekorativní glóbus, nikoli pro přesnou kartografii.
