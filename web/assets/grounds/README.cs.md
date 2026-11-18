# Přibalené podstavce

`catalog.json` určuje přednastavené GLB modely nabízené pod volbou **Vlastní podstavec** vedle uživatelských uploadů. Seznam `grounds` je zatím prázdný, stejně jako katalogy výchozích pozadí a animací.

Samostatné soubory `.glb` ukládej do tohoto adresáře nebo jeho podadresářů. Každá položka v `grounds` vyžaduje neprázdná pole `id`, `name`, `file`, `author`, `license` a `source`. Použij stabilní ID začínající `builtin-`, následované nejvýše 56 malými ASCII písmeny, číslicemi, pomlčkami nebo podtržítky; první znak přípony musí být písmeno nebo číslice. `file` je relativní cesta s dopřednými lomítky. Přidání modelů ani změna seznamu nevyžaduje úpravu aplikačního kódu.

Modely musí používat binární glTF 2.0, obsahovat geometrii a mít vložené všechny buffery i textury. Jeden model může mít nejvýše 50 MiB; katalog podporuje až 200 položek a 1 MiB JSON. Externí cesty a přechod do nadřazených adresářů jsou odmítnuté. Pod `/assets/grounds/` se poskytují pouze modely uvedené v katalogu a `catalog.json`.

Zachovej nášlapný povrch v bodě X=0, Z=0. Aplikace určí jeho výšku paprskem shora a největší vodorovný rozměr přizpůsobí průměru vestavěného podstavce. Současné ovladače velikosti, natočení a výškového posunu platí i pro přibalené modely; jejich materiály a textury zůstávají zachované.

Přibalené modely jsou jen ke čtení a nelze je smazat přes aplikaci. Zůstávají oddělené od uživatelských uploadů a nekopírují se do uživatelských dat ani záloh. Prázdný katalog nepřidá žádné modely. Zachovávej stabilní ID, protože na ně odkazuje uložený výběr.

Před distribucí modelů ověř jejich původ, oprávnění k redistribuci a úpravám, omezení použití a požadované uvedení autorství. Požadovaná oznámení uchovávej vedle souborů a v katalogu zaznamenej autora, licenci a zdroj.
