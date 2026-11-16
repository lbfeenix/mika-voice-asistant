# Přibalené prostředky: animations

`catalog.json` je napojený na knihovnu aplikace a HTTP cesty `/assets/animations/`. Seznam `animations` je nyní prázdný. **Před distribucí je potřeba připravit licenčně vyřešenou výchozí sadu; zatím není přibalené žádné médium.**

Přidej soubory do tohoto adresáře nebo jeho podadresářů a položky do seznamu `animations`. Každá položka vyžaduje neprázdná pole `id`, `name`, `file`, `author`, `license` a `source`. Používej stabilní ID začínající `builtin-`, za ním nejvýše 56 malých ASCII písmen, číslic, pomlček nebo podtržítek; prvním znakem přípony musí být písmeno nebo číslice. `file` je relativní cesta s lomítky. Externí cesty, průchody do nadřazených adresářů a symbolické odkazy mimo adresář se odmítají. Zpřístupňují se pouze soubory uvedené v katalogu a samotný katalog.

Podporované soubory: samostatné VRMA 1.0 do 10 MiB. Katalogy podporují nejvýše 200 položek a 1 MiB JSON. Přidání položek nevyžaduje změnu kódu.

Volitelné `rules` poskytují stejná pole `description`, `repeatCount`, `heightOffsetCm` a `danceBpm` jako uploadované animace. Metadata přehrávání se načítají z VRMA souboru. Přibalené animace se zobrazují mezi vestavěnými animacemi, lze je přiřazovat událostem či emoji a stahovat. Pro úpravu vlastností nahraj vlastní kopii.

Přibalené položky jsou jen ke čtení, nabízejí se vedle uživatelských uploadů a aplikace je chrání před změnou či smazáním. Nikdy se nekopírují do zapisovatelného uživatelského katalogu. Existující uploady, úpravy a explicitně prázdné uživatelské knihovny zůstávají zachované; prázdné distribuční katalogy nic nepřidávají.

Před zařazením do distribuce ověř původ, oprávnění k redistribuci a úpravám, omezení použití a uvedení autorství. Požadovaná oznámení uchovej u prostředků. Samotná metadata katalogu nepotvrzují dokončenou licenční kontrolu. Zbývající příprava obsahu a licencí je evidovaná ve `FUTURE_WORK.cs.md`.
