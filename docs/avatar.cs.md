# Avatar, jeho vzhled a Jarvis

[Přehled dokumentace](../README.cs.md)

## Avatar

VRM/VRMA zůstává základem Miky; samotný tanec není důvodem ke změně formátu. Kostra VRM se už řídí také procedurálně s IK, takže VRMA klipy nejsou jediným zdrojem pohybu. Analýza hudby je oddělená od řízení avatara. Zbývající rozšíření tance jsou v [FUTURE_WORK.cs.md](../FUTURE_WORK.cs.md).

**Podlaha** v nastavení vzhledu nabízí **Žádná / Podstavec / Podlaha / Vlastní podstavec**. Vpravo vedle výběru je **Barva podlahy**, společná pro vestavěný podstavec a podlahu. Barva reaguje okamžitě a ukládá se jako `avatarGroundColor`; u vlastního modelu je ovladač neaktivní, aby zůstaly zachované jeho původní materiály a textury.

U volby **Vlastní podstavec** se vedle uživatelských uploadů nabízejí přibalené modely z `web/assets/grounds/catalog.json`, které nelze smazat přes aplikaci. Distribuční katalog je zpočátku prázdný; přidáním samostatných GLB souborů a položek katalogu se nabídka rozšíří bez změny kódu. Lze nahrát více GLB souborů s vloženými texturami (nejvýše 50 MiB na soubor a 50 modelů v knihovně), vybrat je nebo s potvrzením smazat. Externí soubory a URL v modelech nejsou podporované. Model se automaticky zmenší či zvětší podle výšky avatara; jeho největší vodorovný rozměr při velikosti 1 odpovídá průměru vestavěného podstavce. Nášlapná výška se určuje svislým paprskem shora v bodě X=0, Z=0, nikoli podle nejvyššího bodu celého modelu. Zvýšené okraje tak zarovnání neovlivní. Pokud ve středu povrch chybí, model se nezobrazí a zobrazí se chyba. **Velikost podstavce**, **Natočení podstavce (stupně)** a **Výškový posun podstavce** umožňují doladění; výškový posun je násobek výšky avatara. Volba modelu a doladění jsou společné pro vlastní podstavce a ukládají se jako `avatarGroundModel`, `avatarGroundScale`, `avatarGroundRotation` a `avatarGroundOffset`. Nahrané modely zůstávají místní a jsou součástí záloh i obnovy.

Vestavěný nízký kruhový podstavec a širší podlaha s měkkým okrajem se přizpůsobují výšce avatara a zůstávají pod chodidly bez posunu postavy. Všechny varianty používají současné osvětlení a při zapnutých vržených stínech přijímají stín postavy; samy nezajišťují kolize ani neopravují klouzání nohou v animacích. Volba se ukládá jako `avatarGround` (`none` / `pedestal` / `floor` / `custom`), výchozí je `none`. Základní vzhled lze přepsat přes `values.avatarGroundAppearance` v `.local/config.json`; výchozí hodnoty jsou v `config.defaults.json`. Objekt obsahuje `color` (barva `#RRGGBB`, použitá při chybějícím explicitním `avatarGroundColor`), `pedestalRadius`, `pedestalHeight` a `floorRadius` (rozměry jako násobky výšky avatara). Prázdné přepsání zachovává výchozí vzhled.

Osvětlení a stíny byly dokončené a uživatelem přijaté 10. listopadu 2026. Další rozšiřování osvětlení, samostatné ovládání podlahového stínu ani nastavení podle avatara se nyní neplánují; prostředí je samostatný odložený námět ve FUTURE_WORK.

### Vlastní postavy a výběr

V sekci **Nastavení → Avatar** je knihovna postav:

1. Pomocí **Přidat vlastní postavy VRM** vyber jeden nebo více souborů `.vrm`.
2. V seznamu **Vybraná postava** zvol model. Načte se do náhledu a úspěšný výběr se uloží na server.
3. Použij **Zamávat**, **Přikývnout** nebo **Test pohybů a mimiky**. Test trvá asi sedm sekund:
   pravá ruka s úsměvem, levá ruka bez úsměvu a přikývnutí. Pro ústa spusť hlasovou ukázku v nastavení hlasu odpovědi.
4. **Smazat vybranou postavu** odstraní vlastní model a vrátí výběr k záložní postavě. Přibalené modely smazat nelze.

Pohled ve všech režimech ovládáš levým tlačítkem (otáčení), pravým tlačítkem (posouvání) a prostředním tlačítkem nebo kolečkem (přiblížení). Shift + levé tlačítko je vypnuté.
**Nastavení → Avatar - animace → Udržovat maximálně 30 FPS** snižuje zatížení procesoru omezením přepočtů avatara na 30 snímků za sekundu. Ve výchozím stavu je zapnuté. Po vypnutí se využije obnovovací frekvence monitoru. Změna platí ihned a ukládá se jako `avatarLimitFps` do `.local/config.json`; skrytý avatar zůstává v obou režimech pozastavený.

Při minimalizaci okna, přepnutí na jiný tab nebo odsunutí avatara mimo zobrazenou část stránky se vykreslovací smyčka úplně zastaví, bez pravidelného kontrolování. Uvolní se vykreslovací buffery a mapy stínů; model a jeho textury zůstávají připravené pro rychlý návrat. STT, TTS a přehrávání zvuku se tím nevypínají. Po návratu se obraz obnoví bez dohánění skrytého času. Samotná neaktivita okna animaci nepozastaví, takže Mika může běžet na druhém monitoru. Úplné překrytí jinou aplikací uspí obraz pouze tehdy, pokud prohlížeč nahlásí stránku jako skrytou; ve Firefoxu na to nelze spoléhat ve všech prostředích.

Při importu a načtení knihovna automaticky obnovuje chybějící vazby pojmenovaných tvarů úst, mrkání a očí. Pokud model nemá oční kosti, ale má všechny čtyři směry pohledu, zapne řízení očí pomocí tvarů a opraví jejich rozsahy. Chybějící tvary může převzít z jiného modelu v místní knihovně pouze při přesné shodě geometrie, pořadí vrcholů, topologie, UV a vah kostry; takto původní Zankou využije tvary z varianty experimental expressions. Opravenou variantu ponech v knihovně jako zdroj. Původní soubory i zálohy se zachovávají; odvozené soubory jsou v `.local/avatar-cache/` a po změně knihovny nebo `data/avatar-expression-aliases.json` se znovu připraví. Informace o modelu označí použití automatických oprav. Zcela chybějící tvary na neznámé geometrii se nevymýšlejí a zbývající omezení zůstávají uvedená ve varování.

**Natočení, přiblížení a posun používají jeden společný stav kamery pro všechny avatary. Natočení se zachovává při přepínání všech čtyř režimů záběru.**

Portrét používá jeden společný anatomický algoritmus bez pravidel podle jména modelu či individuálního ladění.
Ukotvuje oči do 54 % výšky obrazu odspodu i při uloženém šikmém natočení kamery.
Výchozí portrét má navíc odstup odpovídající třem běžným krokům kolečka směrem ven (přibližně o 17 % dál),
při zachování této výšky očí. Platí to i pro záložní portrét podle výšky postavy a portrét v automatickém režimu.
Výšku očí určují oční kosti, jsou-li dostupné; neutrální vrcholy ovlivněné mrkáním určují povrch obličeje
a oblast víček i tehdy, když kůže a vlasy sdílejí geometrii. Z této oblasti se odfiltrují ojedinělé extrémy.
Měřítko obličeje je menší ze vzdálenosti očí od krku a 90 % šířky oblasti víček. Výška záběru je alespoň
4,2násobek tohoto měřítka nebo 1,25násobek šířky ramen; šířka záběru je alespoň 115 % šířky ramen
nebo 165 % šířky oblasti víček. Šířka ramen se měří mezi začátky paží. Perspektivní výpočet zohledňuje
poměr stran panelu, uložené natočení a anatomickou hloubku kolem obličeje a ramen. Celková výška postavy,
obal celého účesu ani předchozí dodatečná rezerva pro velké účesy portrét neurčují.
Rozměrné účesy nebo doplňky mohou přesáhnout tento záběr zaměřený na obličej. Pokud není dostupná geometrie
mrkání, použijí se jako náhrada samotné oční kosti a následně proporce hlavy a krku. Bez použitelné geometrie
hlavy nebo kostí ramen zůstává původní záložní výpočet podle výšky postavy. Automatický režim používá stejný
portrét. Pro použití změn u existujících modelů stačí obnovit stránku; opětovný import není potřeba.

| Záběr | Přiblížení a posun | Reakce na animaci a hovor |
|---|---|---|
| **Portrét** | Dočasné | Další dlouhá animace nebo promluva v hovoru obnoví výchozí portrét. |
| **Celá postava** | Dočasné | Stejné akce obnoví výchozí celou postavu. |
| **Volné** | Ukládají se a obnoví se při návratu do režimu i po restartu. | Animace ani hovor záběr nemění. |
| **Automaticky** | Dočasné | Záběr se obnoví podle situace: dlouhá animace nebo hudba zobrazí celou postavu, hovor a klid portrét. |

Další dlouhá animace či promluva obnoví záběr i tehdy, když je jeho typ stejný jako předtím.
Pouhé otočení se zachová; dočasný zoom a posun se do další akce drží. Při přechodu mezi režimy se dočasné úpravy zahodí.
Přepnutí avatara zachovává natočení i společnou pozici a přiblížení režimu Volné. V ostatních režimech se
dočasný zoom a posun přenesou relativně k výchozímu záběru nového modelu, aby se zachovalo automatické rámování hlavy a ramen.
Pokud právě táhneš myší, situační přechod počká na uvolnění. Gesta doprovázející hovor nebo samostatné průpovídky se za dlouhou samostatnou animaci nepovažují.

V nastavení avatara lze upravit **Minimální délku animace pro obnovení záběru** (0–3600 sekund, výchozí 4 sekundy).
Práh určuje i dlouhé animace, které obnovují dočasný záběr v režimech Portrét a Celá postava.
Počítá se i opakování; nula povolí každou skutečnou animaci, ale samotný klidový stav obnovu nespustí.
Hodnota se ukládá v `.local/config.json` jako `avatarAutoMinDuration`.
V automatickém režimu zapnutá analýza hudby a pohyb podle hudby drží celou postavu i v tichých pasážích, nezávisle na intenzitě tance.
Aktivní hlasový rozhovor, příprava odpovědi, její přehrávání a ruční nahrávání mají přednost a volí portrét;
pouhé naslouchání před oslovením ani zachycený zvuk hudby nejsou rozhovor. Samostatná průpovídka hudební záběr nepřeruší.
Plynulé přechody trvají **2 sekundy**, návrat po skončení pohybu v automatickém režimu má prodlevu **2 sekundy**.
Celá postava má rezervu nad hlavou a pod chodidly; konkrétní klip přesto může vystoupit z běžného prostoru postavy.
Výchozí volba zůstává **Portrét**.

**Reset pozice** obnoví společnou kameru včetně natočení zepředu a odstraní uložené natočení i volný pohled pro všechny avatary.
Režim nemění: Portrét obnoví portrét, Celá postava i Volné obnoví celou postavu a Automaticky zvolí záběr podle aktuální situace (při tanci celou postavu, při hovoru nebo v klidu portrét).
V automatice tedy reset uprostřed tance neodskočí na portrét. **Návrat do klidu** dál ovládá pouze animace.

Do `avatarCamera` v `.local/config.json` se ukládá jeden společný směr kamery `direction` a samostatný volný pohled `free` (vzdálenost a cíl), nikoli dočasné záběry.
Smazání avatara společnou kameru zachová. Ukládá se pouze aktuální formát `direction` a `free`.
Změna velikosti okna zachovává volný i dočasně upravený pohled, výchozí rámování ostatních záběrů přizpůsobí novým rozměrům.

Podporované jsou samostatné binární VRM 0.x a 1.0, nejvýše 100 MiB na soubor a 50 vlastních modelů.
Soubory `.vroid`, FBX a běžné GLB bez VRM kostry nejsou podporované. Textury a buffery musí být uvnitř VRM;
modely s externími cestami či URL se odmítnou. Dostupnost výrazů, kvalita pohybů a náročnost vykreslování závisejí na modelu.
Při neúspěšném přepnutí zůstává předchozí model; při startu s nenačitatelnou uloženou postavou se zkusí záložní.
Použij model, jehož podmínky ti dovolují zamýšlené použití. Autor a licenční údaj z modelu se zobrazují u výběru.

Při načtení Mika automaticky zohledňuje rozdílné osy VRM 0.x a VRM 1.0. Vlastní gesta, klidová póza,
orientace dlaní a procedurální pohyby se přizpůsobí verzi modelu, aby spuštění paží u VRM 0.x ruce naopak
nezvedalo. Export vlastních gest do VRMA používá jednotné osy animace bez ohledu na verzi zdrojové postavy;
importované VRMA se převádějí pro cílový model samostatně, bez dvojí korekce.

Automatické umístění centruje tělo vodorovně i do hloubky podle pánve kostry, nikoli podle středu obalu
celé geometrie. Nesymetrické vlasy, oblečení nebo doplňky tak neposouvají tělo mimo střed výchozího záběru.
Před měřením se po korekci os přepočítají světové transformace celé hierarchie, aby zastaralé transformace
kostí nezvětšovaly obal modelu. Výška a úroveň podlahy se určují ze skutečných vrcholů včetně aktivních tvarů, nikoli z uložených obalů,
které mohou zahrnovat nepoužité rozsahy tvarů. Pokud jsou dostupné kosti hlavy a chodidel, ze záběru se vyřadí
oddělené geometrie celé nad hlavou plus 30 % vzdálenosti chodidla–hlava nebo pod chodidly minus 20 % této vzdálenosti.
Chybně odsazené oči nebo zatoulaná geometrie tak nezmenšují ani nesnižují viditelné tělo; názvy vyřazených
geometrií se vypíší do konzole prohlížeče. Geometrie zůstávají viditelné a jejich vady se neopravují.
Bez použitelné vzdálenosti hlavy od chodidel se do záběru započítají všechny geometrie. Uložený volný pohled a ruční posun kamery
se řídí pravidly záběru výše; pro jejich odstranění použij **Reset pozice**.
Obě korekce fungují při každém načtení, nemění původní soubor a nevyžadují opětovný import;
po aktualizaci aplikace stačí obnovit stránku. Neopravují chybné přiřazení kostí ani jiné vady konkrétního modelu.

Modely zůstávají lokálně v `.local/files/`, jejich metadata jsou v tabulce `avatar_models` a výběr v `config.json` jako `avatarModel`.
Neodesílají se do LLM. Jsou zahrnuté do denních záloh a obnovy stejně jako přílohy; opakované zálohy neduplikují stejný obsah.
Smazání modelu z knihovny nemaže starší uchovávané zálohy, které ho ještě obsahují.
Uložený výběr se načte při otevření rozhovoru; druhá již otevřená karta ho převezme až po obnovení.

Ověření: `python -m unittest tests.test_avatar_library`; `node tests/test_avatar_library_ui.mjs`.

Avatar se vykresluje lokálně pomocí Three.js a three-vrm. Dodaný VRM model má asi 11 MB;
při běžném spuštění není potřeba npm ani externí 3D služba. Postava nabízí portrét i celou figuru,
mrkání, klidové pohyby, přikývnutí a zamávání. Vypnutí avatara pozastaví jeho vykreslování.
Potvrzená startovací fráze spustí zamávání pravou rukou a úsměv. Přijatá hlasová otázka
spustí zamávání levou rukou s neutrálním výrazem; stejnou levou rukou reaguje ukončovací fráze.
Pokud oslovení i otázka přijdou v jednom úseku, gesta proběhnou postupně. Neoslovená řeč mimo otevřený rozhovor je nespouští.
Gesta čekají na potvrzení lokálním Whisperem po pauze, nejde o průběžnou detekci oslovení uprostřed nahrávky.
Tato potvrzovací gesta jsou nezávislá na klidových pohybech a na volbě výrazů podle emoji.
Pohyb úst vychází z amplitudové obálky přehrávaného WAVu asistenta, respektuje pauzu, posun i větnou frontu.
Každý hlasový WAV má před řečí nastavitelnou rezervu ticha, výchozí hodnota je 125 ms. To poskytne přehrávači a zvukovému zařízení čas
na rozběh a omezuje useknutí prvního slova při spouštění jednotlivých vět. Původní zvukové vzorky se neořezávají;
délka WAVu i animace úst zahrnují toto úvodní ticho. Na konkrétním headsetu je potřeba výsledek ověřit poslechem.
Nejde zatím o přesné rozpoznávání hlásek; mikrofon pohyb úst neřídí.

Emoji v odpovědi a běžné textové smajlíky (`:)`, `:-(`, `;-)` apod.) se nečtou nahlas.
V textu chatu zůstávají. Známé smajlíky během přehrávání vyvolají úsměv, smutek, hněv,
překvapení, klidný výraz nebo mrknutí. Emoji bez přiřazení se pouze vynechají z hlasu.
Poloha výrazu se odhaduje z polohy smajlíku v úseku; nejde o přesné časování ke slovům.
Samotný smajlík se přehraje jako 1,6 s tichý úsek s výrazem. Pauza či zastavení výrazy vypne.
Volba **Výrazy obličeje podle smajlíků v odpovědi** je v **Nastavení → Avatar - animace**, výchozí stav je zapnuto a ukládá se společně s dalšími volbami.

Přiřazení lze upravit v **Nastavení → Avatar - animace → Přiřazení smajlíků v odpovědi**: přidat smajlíky oddělené mezerami, vybrat výraz a systémovou nebo nahranou VRMA animaci, vypnout položku nebo ji s potvrzením smazat. Změny se ukládají automaticky. Tlačítkem přehrání vedle animace lze přímo vyzkoušet její náhled. Výchozí 👋 spouští mávnutí a 🤷 pokrčení ramen; podporovány jsou varianty odstínu kůže a pohlaví. Gesta se časují přibližně podle řeči, neopakují se při každém snímku a při obsazeném avataru se přeskočí. Pauza gesto zastaví. Uživatelský seznam `emojiMappings` v `.local/config.json` nahrazuje výchozí seznam z `config.defaults.json`, včetně prázdného seznamu.

Model `VRM1_Constraint_Twist_Sample` v1.0.1: © 2022 pixiv Inc.,
[zdroj](https://github.com/pixiv/three-vrm/blob/dev/packages/three-vrm/examples/models/VRM1_Constraint_Twist_Sample.vrm),
[licence VRM 1.0](https://vrm.dev/licenses/1.0/). Licenční metadata jsou součástí souboru `web/assets/avatars/avatar.vrm`.
Přibalené postavy jsou ve `web/assets/avatars/` a jejich seznam určuje `catalog.json`. Další samostatné VRM soubory a položky katalogu rozšíří nabídku bez změny aplikačního kódu. Položka `builtin` zůstává záložní; další položky mají stabilní ID `builtin-…`. Uživatelské uploady zůstávají v uživatelské knihovně. Licenční metadata katalogu nejsou potvrzením prověřeného oprávnění k redistribuci.
Budoucí výchozí pozadí, animace VRMA a nahrávky zvukových reakcí mají vyhrazené adresáře `web/assets/backgrounds/`, `web/assets/animations/` a `web/assets/sounds/`, každý s prázdným `catalog.json` a dokumentací. Katalogy jsou napojené na knihovny a HTTP cesty k prostředkům. Položky z katalogů se nabízejí vedle uploadů jako prostředky jen ke čtení. Příprava konkrétního výchozího obsahu a vyřešení licencí zůstává ve `FUTURE_WORK.cs.md`.
Licence knihoven jsou součástí `web/vendor/avatar.bundle.js.LEGAL.txt`.
Při změně zdrojů avatara spusť `npm ci` (poprvé) a `npm run build:avatar`; aplikace používá hotový lokální balíček.

Ověření nastavení a rozmístění ovládání bez skutečného prohlížeče: `node tests/test_settings_view.cjs`.
Ověření klidových paží a zamávání na kostře dodaného modelu: `node tests/test_avatar_pose.mjs`.

## Kde hledat avatary

Tip od uživatele (6. listopadu 2026):
[VRoid Hub – modely s filtrem použití ostatními uživateli](https://hub.vroid.com/en/models?is_other_users_available=1&is_downloadable=1&characterization_allowed_user=everyone).
[Free VTuber Models](https://vtubeme.com/free-vrm-avatars).
[Sketchfab – modely mimo VRM](https://sketchfab.com/3d-models/categories/characters-creatures?features=downloadable+animated&sort_by=-likeCount&cursor=cD0xMTY4).

Možný zdroj bezplatných avatarů pro vyzkoušení. U konkrétního modelu ověřit možnost
stažení jako VRM a podmínky použití autora; samotný filtr neznamená, že každý model
lze stáhnout nebo libovolně používat. Stažený soubor VRM lze přidat do knihovny postav
v aplikaci.

Aplikace na správu avatarů a jejich editaci jsou:
[VTuber Maker](https://store.steampowered.com/app/1368950/VTuber_Maker/).
[VRoidStudio](https://vroid.com/en/studio).

V **Nastavení → Nastavení aplikace → Pozadí a orámování** vyber styl pozadí: **Transparentní** zobrazuje průhledné pozadí bez rámečku, **Dle aplikace** původní gradient s tenkým rámečkem, **Celá obrazovka** rozšíří rozhovor pod horní lištou na celou šířku okna s průhledným pozadím avatara a **Obraz** nabízí obrázek z místní knihovny PNG/JPG/WebP a výběr rámu obrazu. Změny se projeví ihned a ukládají se na serveru; obrázky jsou součástí záloh. Výběr Rám obrazu nabízí Bez rámu a rám 01. Dekorativní rám přesahuje oblast avatara o odsazení elementu `main`: na desktopu o 24 px nahoře a dole a 32 px vlevo a vpravo (celkem +48 px na výšku a +64 px na šířku). Na užším displeji přebírá aktuální odsazení stránky. Rám obrazu nemění záběr avatara ani rozvržení obsahu. Obrázky vyplňují plochu se zachováním poměru stran a mohou se oříznout.

## Režim zobrazení Jarvis

V **Nastavení → Nastavení aplikace → Zobrazení** vyber režim **Avatar** nebo **Jarvis**. Po návratu do režimu Avatar se načte naposledy vybraný VRM model. Při zvoleném režimu Jarvis se v témže bloku zobrazí odpovědi na pohybové příkazy. Přepnutí jazyka komunikace otevře druhou uloženou verzi. Texty podporují stejné ICU šablony jako reakce na události. Každý neprázdný řádek představuje jednu náhodně vybíranou variantu; použije se jazyk komunikace bez přepnutí na druhý jazyk při prázdném poli. Prázdné pole znamená ticho. Je-li vybraný Jarvis, u vlastních událostí s alespoň jednou přiřazenou animací tyto texty nahrazují původní text i hlasový zvuk reakce. Kosterní animace se přeskočí. Systémové události a vlastní události bez animací používají své běžné reakce. Nastavení se ukládá do `.local/config.json`; distribuční výchozí hodnoty jsou prázdné. Rozpoznání a výběr odpovědi probíhají místně bez LLM.

**Jarvis** zobrazuje hologram mimo knihovnu VRM modelů. Celý hologram tvoří planeta Země, prostorové zvukové vlny, prstenec z krychlí a světelné body rozmístěné v objemu; nepoužívá VRM ani kostru. Každý hlasový prstenec tvoří tři otevřené zvlněné pásy s jemnou sítí; mají hloubku i při pohledu z boku. Při řeči se objevují kratší nepravidelné vlnky a lokální trhání sítě. Scénu doplňují čtyři tenké technické kružnice, 2 600 světelných teček zahuštěných u hlasových prstenců a tlumená záře, která v klidu pomalu kolísá a při řeči zesílí. Celá scéna používá společné prostorové otáčení a perspektivní projekci. Krychle mají stínované stěny a svítící hrany; planeta zakrývá vzdálenější části hologramu. Vykreslování přednostně používá WebGL 2: pohyb částic, deformace prstenců, osvětlení a prostorová projekce se počítají v GPU shaderech. Geometrie se nahrává jednou, bez textur a dodatečných obrazových bufferů; při nečinnosti CPU předává pouze parametry animace. Není-li WebGL 2 dostupné, použije se původní Canvas 2D. Při jeho výběru se lidská postava nenačítá. Vnější vlny reagují na připojený mikrofon (ruční i průběžné naslouchání), vnitřní na přehrávaný hlas Miky včetně streamovaného TTS. Mikrofon sám nezapíná. Planeta se otáčí ve všech třech osách, s jasnými předními a tlumenými zadními obrysy kontinentů nad jemnou drátěnou sítí. Mapová data jsou přibalená v `web/assets/jarvis/earth-coastlines.json` a nevyžadují internet.

Při přiblížení nebo zvětšení okna WebGL automaticky přepíná na podrobnější pobřeží v `web/assets/jarvis/earth-coastlines-detail.json` (5 128 bodů místo 2 797). Obě geometrie připraví jednou; při změně velikosti pouze vybere GPU buffer. Přepnutí zohledňuje hustotu pixelů displeje a má odstup mezi zapnutím a vypnutím detailů, aby mapa při drobných změnách velikosti neblikala. Canvas 2D zachovává úspornou mapu.

Tažením myší otáčej celým hologramem, **Shift + tažení** jej otáčí v rovině obrazovky a kolečko mění jeho velikost. Automatické otáčení planety se při manipulaci pozastaví a po krátké prodlevě plynule pokračuje. Po zaměření hologramu lze použít šipky, **+/-** a **Home**. **Reset pozice** v části **Zobrazení** obnoví pohled. Úpravy se uchovávají po dobu otevření stránky i při přepínání režimů. **Automatické otáčení planety** se ukládá samostatně a volba **Zobrazit Jarvise nebo avatara** ovládá viditelnost obou režimů. V režimu postavičky na ploše funguje i hologram; při proklikávání lze ovládání myší odemknout vypnutím proklikávání. Základní reakce na dvojklik podporují oblasti Celý avatar a Mimo avatara. Kosterní animace a nastavení těla, osvětlení či podstavce pro Jarvis neplatí; hlasové reakce pokračují. Pozadí a orámování jsou společné pro oba režimy.

Jarvis respektuje omezení pohybu a pozastaví vykreslování při skrytí či úsporném režimu. Při vypnutí zobrazení nebo přepnutí na režim Avatar uvolní GPU geometrii a shadery a zmenší kreslicí buffer. Úsporný režim navíc řízeně uvolní WebGL kontext, pokud to prohlížeč podporuje; po návratu se scéna obnoví. Základní geometrie včetně obou podrobností pobřeží má přibližně 2,17 MiB; další paměť spotřebují kreslicí buffer a ovladač podle velikosti okna a hustoty pixelů. Dosavadní nastavení pozadí Jarvis se při načtení převede na režim Jarvis se zapnutým zobrazením a transparentním pozadím. Barevná varianta aplikace Jarvis zůstává samostatná.

Jarvis je funkční základ pro další rozšiřování holografického zobrazení. Jeho vzhled, reakce na zvuk a interakce budeme dále postupně rozvíjet podle používání a domluvy s uživatelem; konkrétní rozšíření a jejich priority zatím nejsou pevně stanovené. Záměr dalšího rozvoje je vedený ve [FUTURE_WORK.cs.md](../FUTURE_WORK.cs.md). GPU renderer a shadery obsahuje `web/jarvis-webgl.js`, referenční Canvas renderer a geometrii pro výběr myší `web/jarvis-scene.js`, zvukové vstupy, ovládání a běh animace `web/jarvis.js`. Skutečnou kompilaci shaderů, porovnávací snímky a obnovu kontextu ověřuje `node scripts/check_jarvis_webgl.cjs`; výsledky ukládá do `test-output/jarvis-webgl/`. Tento test používá Electron a nenahrazuje měření celkové spotřeby CPU ve Firefoxu.

Zvukové prstence, technické kružnice a prstenec z krychlí jsou kolem Země nakloněné v různých rovinách. Částice sledují roviny zvukových prstenců.

### Projektová bublina v Jarvisu a u Avatara

Přehled **Znalosti** podporuje připnutí konkrétního rozhovoru, tématu, seznamu z Paměti
nebo projektu jako samostatné bubliny. Volba **Zobrazovat připnuté bubliny** řídí jejich
viditelnost v obou scénách. Více popisuje [Mapa znalostí](conversation.cs.md#mapa-znalostí-paměť-a-projekty).

Následující část popisuje starší tematické projektové záznamy. U témat, která je už mají,
se dají otevřít tlačítkem **Starší projektové záznamy** v podrobnostech znalostí.

Z podrobností tématu můžeš otevřít editor jeho existujících projektových záznamů.
Ulož krátký stav, potvrzená rozhodnutí a otevřené kroky. V editoru
vyhledej zprávy a zvol, které zprávy nebo jejich přílohy připojit jako podklady.

Bubliny se objeví kolem hologramu nebo Avatara. Kliknutí otevře editor příslušného projektu.
Menší bubliny zaměří rozhodnutí, otevřené kroky nebo podklady, pokud daná část obsahuje záznamy.
U Avatara vychází velikost bublin z výchozího portrétu. Při plynulém oddálení na celou postavu
se bubliny postupně zmenšují spolu s postavou.
Další bubliny využívají největší volné mezery v prostoru při výchozím pohledu a mají mírně
odlišné vzdálenosti od středu. Při otáčení scény se vzdálenější bubliny postupně zeslabují
až na 25 % krytí. Tažení levým tlačítkem otáčí pohled,
pravé tlačítko ho posouvá, kolečko přibližuje. U Jarvise lze po zaměření scény posouvat
i pomocí **Alt + šipky**. Volná část scény zůstává ovladatelná.
U postavičky na ploše zůstávají při zapnutém proklikávání dostupné i bubliny a jejich editor.
Tlačítko **Použít v rozhovoru** v editoru naváže na připojené téma a nad otázkou zobrazí název aktivního projektu.
Běžné prohlížení na výběr kontextu nemá vliv. **Zobrazovat projektové bubliny** v nastavení
**Zobrazení** skryje bubliny ve scéně. Správa z tématu, hledání i aktivní kontext rozhovoru fungují dál.

Ukládání, zálohování a sdílení popisují [Projektové záznamy](conversation.cs.md#projektové-záznamy).

## Stíny a barevné úpravy avatara

Stíny avatara používají ve výchozím nastavení mapu 4096 × 4096 (s omezením podle možností grafiky), přesnější pokrytí postavy a filtrované hrany. Parametry `avatarShadowQuality` lze upravit v `.local/config.json`; distribuční hodnoty jsou v `config.defaults.json`. Vyšší rozlišení zvyšuje nároky na grafickou paměť a vykreslování.

Vedle jasu osvětlení v nastavení Avataru lze upravit kontrast a sytost barev od 0 do 200 %. Hodnota 100 % zachovává původní vzhled; sytost 0 % zobrazuje avatara černobíle. Změny se projeví ihned, ukládají se na serveru a nemění pozadí ani ovládací prvky.
