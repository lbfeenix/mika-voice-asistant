# Obrázky rámů obrazů

Každý rám má vlastní číslovaný adresář, například `01/`, `02/` nebo `03/`.
Do každého adresáře patří dva povinné a jeden volitelný obrázek:

- `corner.png`: levý horní roh, ze kterého rám pokračuje doprava a dolů. Ostatní rohy vzniknou otočením.
- `side.png`: opakovatelný vodorovný úsek horní strany, s vnější stranou rámu nahoře a otvorem pro obraz dole. Ostatní strany vzniknou otočením.
- `center.png`: volitelná ozdoba uprostřed horní strany ve stejné orientaci a měřítku jako `side.png`. Ostatní strany vzniknou otočením. Ozdoba překrývá opakující se stranu a zobrazí se, pouze pokud se celá vejde mezi její rohy.

Použijte PNG s průhledností. Doporučený je čtvercový roh. Pro jednoduché konzistentní skládání použijte stejný rozměr v pixelech pro šířku rohu, výšku rohu a výšku rovného úseku; rovný úsek může mít libovolnou šířku. Například roh 128 × 128 a rovný úsek 256 × 128. Nepřidávejte zbytečné průhledné okraje vně rámu.

Levý a pravý konec `side.png` na sebe musí plynule navazovat při opakování. Rovné úseky přesahují pod každý roh o jednu šířku opakovaného úseku, nejvýše však o velikost rohu. Pravý a dolní konec `corner.png` proto mohou být částečně průhledné a plynule přecházet do rovných úseků. Zachovejte stejné měřítko, barvy a návaznost ornamentů. Vnitřní otvor může obsahovat průhledné pixely.

Zdrojové obrázky připravte v dostatečném rozlišení pro zamýšlenou tloušťku rámu. Otočení obrázků otočí také namalované odlesky a stíny, proto preferujte osvětlení použitelné na všech stranách.

Adresář `01/` obsahuje první dvojici. Tyto soubory jsou distribuovanou součástí aplikace, nikoli uživatelskými uploady. Výběr Rám obrazu nabízí Bez rámu a položky z `catalog.json`. Pro přidání rámu vytvořte další adresář a přidejte záznam do katalogu: `id`, `name`, cesty `corner` a `side`, zobrazovanou velikost rohu `cornerSize`, zdrojovou velikost rohu `sourceUnit` a rozměry obrázku strany `sideSize`. Pro volitelnou ozdobu zadejte také cestu `center` a zdrojové rozměry `[šířka, výška]` v `centerSize`. Velikosti určují společné měřítko všech částí rámu; průhledné místo pod stranou je oříznuté výškou dílu. Změna seznamu rámů nevyžaduje úpravu kódu.

Rám je samostatná vrstva nad scénou, která nezachytává myš. Přesahuje oblast avatara o aktuální odsazení `main`, na desktopu o 24 px nahoře a dole a 32 px vlevo a vpravo; nezvětšuje samotné 3D plátno.
