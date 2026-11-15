# Obrázky rámů obrazů

Každý rám má vlastní číslovaný adresář, například `01/`, `02/` nebo `03/`.
Do každého adresáře patří tyto dva obrázky:

- `corner.png`: levý horní roh, ze kterého rám pokračuje doprava a dolů. Ostatní rohy vzniknou otočením.
- `side.png`: opakovatelný vodorovný úsek horní strany, s vnější stranou rámu nahoře a otvorem pro obraz dole. Ostatní strany vzniknou otočením.

Použijte PNG s průhledností. Doporučený je čtvercový roh. Pro jednoduché konzistentní skládání použijte stejný rozměr v pixelech pro šířku rohu, výšku rohu a výšku rovného úseku; rovný úsek může mít libovolnou šířku. Například roh 128 × 128 a rovný úsek 256 × 128. Nepřidávejte zbytečné průhledné okraje vně rámu.

Levý a pravý konec `side.png` na sebe musí plynule navazovat při opakování. Pravý a dolní konec `corner.png` musí beze švů navazovat na odpovídající rovné úseky. Zachovejte stejné měřítko, barvy a návaznost ornamentů. Vnitřní otvor může obsahovat průhledné pixely.

Zdrojové obrázky připravte v dostatečném rozlišení pro zamýšlenou tloušťku rámu. Otočení obrázků otočí také namalované odlesky a stíny, proto preferujte osvětlení použitelné na všech stranách.

Adresář `01/` obsahuje první dvojici. Tyto soubory jsou distribuovanou součástí aplikace, nikoli uživatelskými uploady. Výběr Rám obrazu nabízí Bez rámu a položky z `catalog.json`. Pro přidání rámu vytvořte další adresář a přidejte záznam do katalogu: `id`, `name`, cesty `corner` a `side`, zobrazovanou velikost rohu `cornerSize`, zdrojovou velikost rohu `sourceUnit` a rozměry obrázku strany `sideSize`. Velikosti určují společné měřítko rohů a stran; průhledné místo pod stranou je oříznuté výškou dílu. Změna seznamu rámů nevyžaduje úpravu kódu.

Rám je samostatná vrstva nad scénou, která nezachytává myš. Přesahuje oblast avatara o aktuální odsazení `main`, na desktopu o 24 px nahoře a dole a 32 px vlevo a vpravo; nezvětšuje samotné 3D plátno.
