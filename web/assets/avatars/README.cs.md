# Přibalené postavy

Přibalené samostatné VRM modely ukládej do tohoto adresáře nebo jeho podadresářů.
`catalog.json` určuje modely nabízené vedle uživatelských uploadů. Přidání modelu nevyžaduje změnu kódu.

Každá položka v `avatars` obsahuje:

- `id`: stabilní identifikátor. Pro záložní model zachovej `builtin`; další modely označuj `builtin-<název>` s malými ASCII písmeny, číslicemi, pomlčkami nebo podtržítky.
- `file`: relativní cestu k `.vrm` uvnitř tohoto adresáře s lomítky. Externí cesty a průchody do nadřazených adresářů se odmítají.
- `name`, `author`, `version`, `license`: neprázdná zobrazovaná metadata. Lze přidat další údaje o původu.

Zachovej alespoň položku `builtin`. Po vydání neměň ID, protože na ně odkazuje uložený výběr.
Všechny modely z katalogu jsou chráněné před smazáním přes aplikaci. Uploadované modely zůstávají v uživatelské knihovně.

Současný `avatar.vrm` je dosavadní ukázkový model pixiv přesunutý beze změny obsahu.
Zapsaná adresa licence pochází z předchozích metadat aplikace; nejde o dokončenou licenční kontrolu.
Před distribucí ověř u každého modelu původ, vložená omezení, oprávnění k redistribuci a úpravám i požadované uvedení autorství. Příslušná oznámení uchovej u modelu.
