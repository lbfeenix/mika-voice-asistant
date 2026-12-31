# Avatar, jeho vzhled a Jarvis

[Přehled dokumentace](../README.cs.md)

## Mika na Meta Quest 3S

Mika běží na počítači. V prohlížeči Questu můžeš poslouchat zvuk PC a používat mikrofon
headsetu i před vstupem do smíšené reality. Ve smíšené realitě (MR) se v pokoji objeví
vybraný VRM avatar. U systémového avatara se použije poslední VRM.

### První připojení

1. Připoj počítač a Quest ke stejné důvěryhodné domácí síti. Na PC spusť Miku a nech její
   okno otevřené. Pro sestavení stránky potřebuješ Node.js a závislosti projektu (`npm ci`).
2. V **Nastavení → VR headset** pod Mikrofonem vyber adresu svého síťového adaptéru.
   Stiskni **Povolit místní párování**. Pokud se ozve firewall Windows, povol připojení
   v soukromé síti. Nastavení zobrazí adresu HTTPS, otisk certifikátu a osmimístný kód.
3. V Quest Browseru otevři vypsanou adresu. Mika používá vlastní certifikát. Při upozornění
   ověř adresu a otisk SHA-256 podle nastavení na PC. Výjimku může prohlížeč vyžadovat opakovaně.
4. Zadej kód a spáruj headset. Přístup si uloží Mika i prohlížeč Questu. Při dalším spuštění
   stačí otevřít stejnou adresu. Pro stálou adresu lze v routeru rezervovat IP počítače.
   Při výměně headsetu, změně adresy, smazání dat prohlížeče nebo zablokování párování po pěti
   chybných pokusech zvol **Zapomenout headset a vypnout připojení** a párování zopakuj.
5. Pro MR vyber na PC model VRM a v Questu zvol vstup do smíšené reality. Povol přístup
   k prostoru, pokud o něj prohlížeč požádá. Zvuk funguje i při chybě načítání modelu.

### Zvuk a mikrofon

Obě volby jsou ve výchozím stavu vypnuté a lze je měnit samostatně během spojení.

- **Reproduktory** přenášejí zvuk výchozího výstupu Windows včetně hlasu Miky, hudby
  a oznámení. Zvuk zůstává slyšitelný na PC. Aplikace se samostatným výstupem a chráněný
  obsah mohou v přenosu chybět. Spárovaný Quest přijímá zvuk přímo z Miky přes HTTPS
  v domácí síti. Stereo při 48 kHz potřebuje přibližně 3,1 Mb/s. Pokud prohlížeč headsetu
  nepodporuje přímé zpracování zvuku, Mika použije WebRTC přes stránku na PC.
  Pokud prohlížeč pozastaví přehrávání, klepni na stránku v Questu.
- **Plynulost zvuku** — V **Nastavení → VR headset** na PC můžeš za běhu upravit přímý přenos PCM.
  **Rezerva zvuku PCM** (50–1000 ms, výchozí 200 ms) určuje, kolik zvuku Quest připraví
  na začátku a po výpadku. Menší rezerva zkrátí zpoždění, ale zvyšuje riziko výpadků.
  **Strop fronty PCM** (60–1200 ms, výchozí 250 ms) musí být alespoň o 10 ms vyšší než rezerva.
  Po překročení stropu Quest přeskočí starší zvuk a vrátí se na nastavenou rezervu.
  Při poslechu propojí obě místa krátkým prolnutím. Při delším výpadku můžeš
  slyšet pauzu a krátký přeskok. K době ve frontě se přičítá přenos a zvukový výstup headsetu.
  U záložního přenosu WebRTC zůstává rezerva na PC mezi 160 a 450 ms.
  V **Nastavení → VR headset** na PC poznáš přímé spojení podle označení **PCM** a záložní
  podle **WebRTC**. Vedle označení uvidíš počet výpadků při přehrávání, z toho počet
  přeplnění paměti, nejdelší prodlevu mezi dodávkami dat a aktuální rezervu. Při plynulém
  přenosu přichází v průměru přibližně 1 000 ms zvuku za sekundu přehrávání. Ticho ve
  zdrojovém zvuku se do výpadků nezapočítává.
- **Měření výpadků PCM** — Při přímém spojení se časové údaje automaticky ukládají do
  `logs/quest-audio.jsonl` na PC. Soubor má limit 16 MB a dvě starší kopie. Zvuk se neukládá.
  Výpadky a změny tempa lze dohledat i bez přesného času. Číslo spojení `stream` a pořadí bloku
  propojují záznamy z obou zařízení. Řádky `pc` obsahují pořadí, počet vzorků na kanál,
  čas zachycení od začátku měření v µs, stav PortAudio, čekání na zápis a délku zápisu v µs.
  Přímý zvuk odesílá samostatný proces Miky, který obsluhuje HTTPS pro headset.
  V úvodním záznamu spojení ho poznáš podle `senderPid`. Při ukončení spojení během zápisu
  obsahuje `failedWrite` číslo nedokončeného bloku, `waitUs` čekání a `writeUs` dobu zápisu v µs.
  Při `isolated: true` běží snímání Windows v samostatném procesu. Sedmý údaj v `pc` měří
  dobu od zachycení do převzetí bloku serverem v µs. Je součástí čekání na zápis.
  `dropped` počítá bloky vyřazené z fronty na PC. V `arrivals` je pořadí bloku, čas příjmu
  v prohlížeči v µs a pozice zvukových hodin při předání přehrávači ve vzorcích.
  Porovnávej časové rozestupy mezi bloky, každé zařízení má vlastní hodiny.
  V `quest` najdeš nejnižší zásobu ve vzorcích na kanál (`minimum`, −1 při čekání),
  poslední okamžik vyčerpání zásoby (`underrunFrame`) a odchylku tempa (`speedPpm`,
  10 000 znamená zrychlení o 1 %). Mezera v číslech hlášení `report` může znamenat
  chybějící diagnostiku. Záznam končí u přehrávače v prohlížeči.
  `skippedFrames` udává celkový počet přeskočených vzorků na kanál po spuštění přehrávání.
- **Mikrofon** vyžaduje oprávnění v prohlížeči Questu. Při zapnutém rozpoznávání řeči Mika
  začne naslouchat přes headset podle povelů nastavených na PC. Při odpojení se obnoví
  předchozí režim. U ručního nahrávání se nový zdroj použije při příštím připojení mikrofonu.
  Pro hlasové otázky levou rukou nebo levým ovladačem zapni na PC také jazykový model a syntézu
  řeči a vyber hlas a model.
  Pro každou takto položenou otázku Mika načte aktuální výběr modelu a nastavení
  webového vyhledávání z PC. Dotaz sestavuje stejně jako na PC, včetně místního času
  a časového pásma počítače. Použije **Výchozí obec nebo adresu** z profilu, pokud v otázce
  neuvedeš jiné místo. Polohu z prohlížeče v tomto režimu Mika nezjišťuje.
  Propojení s Home Assistantem, kalendářem, pamětí a připomínkami řídí stejné nastavení na PC
  jako ve webovém chatu. Quest u hlasových příkazů přečte aktuální potvrzení, i když se příkaz
  do historie neukládá. Návrh vývojového úkolu vyžaduje editor na PC.
- Spojení používá adresu v soukromé síti, HTTPS a přímý přenos WebRTC bez externí služby.
  Router musí propouštět TCP na portu 8766 a přímou komunikaci mezi zařízeními přes UDP.
  U opakovače Wi-Fi zkontroluj izolaci klientů. Po výpadku se stránka zkusí znovu připojit.
- Zavřením stránky v Questu přenos ukončíš. Ukončením MR se vrátíš na stránku se zvukem.
  Nastavení připojení, certifikát a přístupové údaje jsou v `.local/quest/`.

### Ovládání v MR

- **První umístění** — V Questu zapni sledování rukou a povol ho v prohlížeči. Zamiř pravou
  rukou na podlahu a nad zeleným kroužkem spoj palec s ukazováčkem. Mika se otočí k tobě.
  Modrý kroužek se ukáže, když míříš na nohy Miky nebo na podlahu do 39 cm od středu
  kroužku. Jakmile zamíříš jinam, kroužek zmizí. Když míříš mimo Miku a kroužek, paprsek
  zmizí a sevření prstů nic neudělá.
- **Přesun** — Zamiř pravou rukou dovnitř modrého kroužku, spoj prsty a drž je u sebe.
  Mika se posouvá s paprskem po podlaze. Bod uchopení zůstává pod paprskem i při přejetí
  přes postavu. Oddálením prstů Miku položíš. Pokud při uvolnění nemíříš na podlahu nebo
  Quest ztratí sledování ruky, Mika se vrátí na původní místo. Výška a natočení se zachovají.
- **Otočení** — Uchop pravou rukou modrý obvod kroužku. Pohybem ruky do strany Miku otočíš.
  Posun o 20 cm odpovídá čtvrt otáčky. Žlutý bod ukazuje směr natočení. Výška je pevná.
- **Kliknutí na Miku** — Zamiř pravou rukou na postavu a krátce spoj palec s ukazováčkem.
  Bod ukazuje přibližné místo zásahu. Při sevření se určí oblast stejně jako při dvojkliku
  na PC. U chodidel má přednost kroužek. V těsné blízkosti Miky paprsek zmizí a ruka slouží
  k přímému dotyku.
- **Ovladače** — Pravou spouští Miku umístíš nebo na ni klikneš. Spoušť podrž uvnitř
  kroužku pro tažení nebo na jeho obvodu pro otočení. Při otáčení pohni ovladačem do strany.
  Levou spouští nahráváš hlas.
- **Pohlazení po hlavě** — Přejeď dlaní nebo prsty po temeni asi o 7 cm. Vzdálenost se
  přizpůsobí velikosti postavy. Mika se usměje. Pro další pohlazení ruku oddal.
- **Plácnutí do dlaně** — Zvedni u Miky otevřenou ruku prsty nahoru. Když má Mika volné
  ruce, na chvíli ti nabídne protější dlaň. Plácni do ní otevřenou dlaní a Mika přikývne.
  Poloha dotyku se odvozuje od kostry vybraného modelu a může se lišit podle jeho proporcí.
- **Vlastní reakce** — V **Nastavení → Reakce na události** vyber u zapnuté reakce oblast
  dvojkliku nebo samostatně **Quest · Pohlazení po hlavě** či **Quest · Plácnutí do dlaně**.
  Přiřaď jí repliku nebo animaci. Volba pro kliknutí kamkoli na avatar platí pro míření rukou
  i ovladačem.
  Gesta vyhodnocuje headset a na PC posílá jen typ gesta nebo oblast zásahu. Nastavená
  reakce se přehraje v headsetu. Během nahrávání otázky nebo hlasové odpovědi jsou dotyky
  pozastavené.
- **Pohled a avatar** — Mika sleduje polohu headsetu podle nastavení pohledu. Změnu VRM
  na PC Quest kontroluje každých pět sekund a načtený model umístí na stejnou pozici.
  I když máš na PC zapnutého Jarvise, v **Nastavení → Avatar** můžeš vybrat, přidat
  nebo smazat model pro Quest. V **Avatar - animace** můžeš upravit pohled, mimiku
  a klidové pohyby. Po přepnutí PC do režimu Avatar se zobrazí stejný model jako v Questu.
- **Hlas** — Při zapnutém mikrofonu můžeš mluvit průběžně. Po umístění Miky můžeš položit
  jednotlivou otázku. Mimo dosah postavy spoj palec a ukazováček levé ruky a drž je u sebe,
  případně podrž levou spoušť.
  Červená tečka označuje nahrávání. Uvolněním otázku odešleš. Během nahrávání se pozastaví
  průběžný přenos povelu do PC. Mika přehraje odpověď přímo v headsetu.
- **Tanec** — Na PC zapni analýzu hudby a tanec. Pro hudbu z jiné aplikace vyber
  **Zvuk počítače přes Windows (WASAPI)** a výchozí výstup systému. Při přímém přenosu do
  Questu používají reproduktory i analýza jeden společný vstup z Windows. Každou funkci
  můžeš zapnout i vypnout samostatně, v libovolném pořadí. Pro hudbu v místnosti
  vyber mikrofon. Pokud je připojený mikrofon Questu, použije se i pro analýzu.
  Quest přebírá rytmus a energii ze všech zdrojů analýzy. Tanec funguje i bez reproduktorů.
  Při přepnutí na jinou aplikaci na PC nech stránku Miky otevřenou na pozadí.
  Po návratu na stránku Mika naváže na rozběhnutou taneční animaci. V Questu tančí dál
  i při otevření nabídky, dokud je postava viditelná. Krátkou mezeru v přenosu rytmu
  překlene podle posledního tempa až po dobu 1,5 sekundy.
- **Reakce a připomínky** — PC řídí načasování, kameru a výběr průpovídek. Po umístění
  avatara se zapnutými reproduktory přehrává reakce headset. Obraz z kamery se nepřenáší.
  Při průpovídkách se ústa řídí přehrávaným hlasem. Pokud má průpovídka vlastní gesto,
  dostane přednost před běžnou animací mluvení. Při přehrávání řeči Miky na PC dostává
  Quest údaje o pohybu úst a výrazu tváře i při zapnutém Jarvisovi. Pohyb úst funguje
  při přímém přenosu zvuku PCM i při přenosu přes WebRTC.
  Při tanci průpovídky čekají. Po ukončení MR se události vrátí na PC.
- **Animace** — Quest přebírá nastavení klidových pohybů, gesta, mimiku, pohyby při
  přemýšlení a mluvení i animace přiřazené reakcím na události. Při změnách na PC se
  nastavení obnoví během několika sekund.

## Avatar

VRM/VRMA zůstává základem Miky; samotný tanec není důvodem ke změně formátu. Kostra VRM se už řídí také procedurálně s IK, takže VRMA klipy nejsou jediným zdrojem pohybu. Analýza hudby je oddělená od řízení avatara. Zbývající rozšíření tance jsou v [FUTURE_WORK.cs.md](../FUTURE_WORK.cs.md).

**Podlaha** v nastavení vzhledu nabízí **Žádná / Podstavec / Podlaha / Vlastní podstavec**. Vpravo vedle výběru je **Barva podlahy**, společná pro vestavěný podstavec a podlahu. Barva reaguje okamžitě a ukládá se jako `avatarGroundColor`; u vlastního modelu je ovladač neaktivní, aby zůstaly zachované jeho původní materiály a textury.

U volby **Vlastní podstavec** se vedle uživatelských uploadů nabízejí přibalené modely z `web/assets/grounds/catalog.json`, které nelze smazat přes aplikaci. Distribuční katalog je zpočátku prázdný; přidáním samostatných GLB souborů a položek katalogu se nabídka rozšíří bez změny kódu. Lze nahrát více GLB souborů s vloženými texturami (nejvýše 50 MiB na soubor a 50 modelů v knihovně), vybrat je nebo s potvrzením smazat. Externí soubory a URL v modelech nejsou podporované. Model se automaticky zmenší či zvětší podle výšky avatara; jeho největší vodorovný rozměr při velikosti 1 odpovídá průměru vestavěného podstavce. Nášlapná výška se určuje svislým paprskem shora v bodě X=0, Z=0, nikoli podle nejvyššího bodu celého modelu. Zvýšené okraje tak zarovnání neovlivní. Pokud ve středu povrch chybí, model se nezobrazí a zobrazí se chyba. **Velikost podstavce**, **Natočení podstavce (stupně)** a **Výškový posun podstavce** umožňují doladění; výškový posun je násobek výšky avatara. Volba modelu a doladění jsou společné pro vlastní podstavce a ukládají se jako `avatarGroundModel`, `avatarGroundScale`, `avatarGroundRotation` a `avatarGroundOffset`. Nahrané modely zůstávají místní a jsou součástí záloh i obnovy.

Vestavěný nízký kruhový podstavec a širší podlaha s měkkým okrajem se přizpůsobují výšce avatara a zůstávají pod chodidly bez posunu postavy. Všechny varianty používají současné osvětlení a při zapnutých vržených stínech přijímají stín postavy; samy nezajišťují kolize ani neopravují klouzání nohou v animacích. Volba se ukládá jako `avatarGround` (`none` / `pedestal` / `floor` / `custom`), výchozí je `none`. Základní vzhled lze přepsat přes `values.avatarGroundAppearance` v `.local/config.json`; výchozí hodnoty jsou v `config.defaults.json`. Objekt obsahuje `color` (barva `#RRGGBB`, použitá při chybějícím explicitním `avatarGroundColor`), `pedestalRadius`, `pedestalHeight` a `floorRadius` (rozměry jako násobky výšky avatara). Prázdné přepsání zachovává výchozí vzhled.

Osvětlení a stíny byly dokončené a uživatelem přijaté 10. listopadu 2026. Další rozšiřování osvětlení, samostatné ovládání podlahového stínu ani nastavení podle avatara se nyní neplánují; prostředí je samostatný odložený námět ve FUTURE_WORK.

### Vlastní postavy a výběr

V sekci **Nastavení → Avatar** je knihovna postav:

1. Pomocí **Přidat vlastní postavy VRM** vyber jeden nebo více souborů `.vrm`.
2. V seznamu **Vybraná postava** zvol model. Před jménem se zobrazí náhled ze souboru VRM, případně silueta, pokud náhled chybí. Náhledy ostatních postav se načtou až po rozbalení seznamu. Výběr můžeš ovládat šipkami a potvrdit klávesou Enter. Úspěšný výběr se uloží na server.
3. Použij **Zamávat**, **Přikývnout** nebo **Test pohybů a mimiky**. Test trvá asi sedm sekund:
   pravá ruka s úsměvem, levá ruka bez úsměvu a přikývnutí. Pro ústa spusť hlasovou ukázku v nastavení hlasu odpovědi.
4. **Smazat vybranou postavu** odstraní vlastní model a vrátí výběr k záložní postavě. Přibalené modely smazat nelze.

Pohled ve všech režimech ovládáš levým tlačítkem (otáčení), pravým tlačítkem (posouvání) a prostředním tlačítkem nebo kolečkem (přiblížení). Shift + levé tlačítko je vypnuté.
**Nastavení → Avatar - animace → Udržovat maximálně 30 FPS** snižuje zatížení procesoru omezením přepočtů avatara na 30 snímků za sekundu. Ve výchozím stavu je zapnuté. Po vypnutí se využije obnovovací frekvence monitoru. Změna platí ihned a ukládá se jako `avatarLimitFps` do `.local/config.json`; skrytý avatar zůstává v obou režimech pozastavený.

Při minimalizaci okna, přepnutí na jiný tab nebo odsunutí avatara mimo zobrazenou část stránky se vykreslovací smyčka úplně zastaví, bez pravidelného kontrolování. Uvolní se vykreslovací buffery a mapy stínů; model a jeho textury zůstávají připravené pro rychlý návrat. STT, TTS a přehrávání zvuku se tím nevypínají. Po návratu se obraz obnoví bez dohánění skrytého času. Samotná neaktivita okna animaci nepozastaví, takže Mika může běžet na druhém monitoru. Úplné překrytí jinou aplikací uspí obraz pouze tehdy, pokud prohlížeč nahlásí stránku jako skrytou; ve Firefoxu na to nelze spoléhat ve všech prostředích.

To platí pro obraz na PC. Při tanci se po návratu obnoví aktuální fáze pohybu.
[Quest](#mika-na-meta-quest-3s) vykresluje postavu samostatně.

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

Avatar se vykresluje lokálně pomocí [Three.js](https://threejs.org/) a [three-vrm](https://github.com/pixiv/three-vrm). Dodaný VRM model má asi 11 MB;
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

Ikona na kartě prohlížeče se při přepnutí mezi režimy Avatar a Jarvis změní ihned.

V **Nastavení → Nastavení aplikace → Zobrazení** vyber režim **Avatar** nebo **Jarvis**. Po návratu do režimu Avatar se načte naposledy vybraný VRM model. Při zvoleném režimu Jarvis se v témže bloku zobrazí odpovědi na pohybové příkazy. Přepnutí jazyka komunikace otevře druhou uloženou verzi. Texty podporují stejné ICU šablony jako reakce na události. Každý neprázdný řádek představuje jednu náhodně vybíranou variantu; použije se jazyk komunikace bez přepnutí na druhý jazyk při prázdném poli. Prázdné pole znamená ticho. Je-li vybraný Jarvis, u vlastních událostí s alespoň jednou přiřazenou animací tyto texty nahrazují původní text i hlasový zvuk reakce. Kosterní animace se přeskočí. Systémové události a vlastní události bez animací používají své běžné reakce. Nastavení se ukládá do `.local/config.json`; distribuční výchozí hodnoty jsou prázdné. Rozpoznání a výběr odpovědi probíhají místně bez LLM.

Po zapnutí Jarvise se uprostřed rozsvítí bod. Během dvou sekund se od vnějšího okraje ke středu
postupně vykreslí soustředné kruhy se stupnicemi. Uprostřed se zobrazí jméno asistentky z pole
`assistantName` velkými písmeny s tečkami mezi nimi (např. M.I.K.A nebo J.A.R.V.I.S).
Při prázdném jménu zůstane střed bez nápisu.
Jednotlivé vrstvy se pak pomalu otáčejí různými směry. Při omezení pohybu se celý motiv zobrazí ihned a zůstane v klidu.

Hlas asistentky vytváří světelnou záři a rozbíhající se tenké kruhy. Po zeslábnutí hlasu si záře
i kruhy krátce podrží jas a pak během přibližně jedné sekundy plynule pohasnou.
Spektrum hlasu směřuje vzhůru a reaguje na zvuk okamžitě. Mikrofon má samostatné spektrum směřující dolů.
Osa analyzátoru leží v šestině výšky zobrazení Jarvise odspodu. Jeho šířka odpovídá přibližně
třetině průměru kruhu.
Obě spektra mohou být viditelná současně. Jarvis využívá stávající mikrofon a hlasový výstup včetně
streamovaného přehrávání. Barevný odstín přebírá z motivu aplikace a respektuje nastavení omezení
pohybu, maximální snímkovou frekvenci a úsporný režim.

Vizuální inspirací pro Jarvise byly [soustředné kruhy v prvních třech sekundách](https://www.youtube.com/watch?v=mSBn5UU6Y38)
a [frekvenční spektrum v čase 0:08–0:10](https://www.youtube.com/watch?v=ABKOTtNqwUs&t=8s).

## Interaktivní vizuální prostor

V hlavní liště lze otevřít **Mapu znalostí**, **Mapu světa** nebo **Astronomii**. Při otevření se
stejná animovaná Mika nebo Jarvis zmenší do rohu nad obsahem. Malou podobu přesuneš za její úchyt;
nová relativní poloha se uloží do nastavení. Běžný záběr
VRM postavy se po zavření vizualizace obnoví. Při přesunu portrétu alespoň pět pixelů nad spodní okraj
je dočasně vidět celá postava. Otevření jiné vizualizace nahradí dosavadní obsah. Nahoře jsou vlevo ovládací
prvky aktivní vizualizace a vpravo ikona zavření, která vrátí běžné zobrazení asistentky nebo Jarvise.
Tlačítko otevřené vizualizace v hlavní liště je zvýrazněné a opětovným stisknutím ji lze zavřít.
Mapa znalostí a Astronomie mají vedle ní ikonu pro obnovení pohledu.
Astronomie má také ozubené kolo **Nastavení**, které otevře samostatné plovoucí okno.
Mapa světa používá vlastní ovládací prvky God's Eye View přímo v mapě.

Obsah používá stejnou středovou plochu a režim pozadí jako běžný avatar. Postranní panely
si zachovají své rozložení a chování v režimu aplikace, obrazu, celé obrazovky i průhledném
režimu. V režimu celé obrazovky se vizualizace rozprostírá přes celou plochu avatara i pod
postranními panely a hlavní hlavičkou. Její ovládací prvky zůstávají dostupné uprostřed pod hlavičkou.

Při přepínání zůstává Mika na uloženém místě, zpočátku vlevo dole. Rozhovor i přehrávání řeči
pokračují. Obsah zůstane otevřený i po dočtení odpovědi nebo při změně tématu. V režimu
[postavičky na ploše](desktop.cs.md) se pro obsah zvětší stejné okno. Po zavření se vrátí
na původní místo.

### Ovládání během rozhovoru

Mapy můžeš ovládat hlasem i písemně. Během odpovědi potřebuješ pro hlasové povely zapnuté
souběžné naslouchání. Výchozí fráze, odpovědi, animace a zvuky si upravíš v
[Reakcích na události](voice-reactions.cs.md#reakce-na-události). Pro volné požadavky na
konkrétní položku nebo místo povol místní nástroje a vyber model, který je podporuje.

- **„Miko, ukaž mi znalosti.“** Otevře se prostorová mapa témat, pamětí a projektů. Povelem
  „Ukaž téma Pohyb avatara“ můžeš zaměřit uložené téma. Podrobnosti najdeš v kapitole
  [Mapa znalostí, Paměť a projekty](conversation.cs.md#mapa-znalostí-paměť-a-projekty).
- **„Miko, ukaž mi to na mapě.“** Když Mika vypráví třeba o Islandu, mapa světa zaměří místo
  z právě čtené části odpovědi. U názvů s více možnými významy vybereš místo z nabídky.
  Pokud má odpověď zdroje, v liště mapy najdeš odkazy. Můžeš tak navázat i na
  [rešerši Last30days](model-providers.cs.md#last30days-aktuální-veřejná-diskuse).
- **„Ukaž další místo.“** Mika vyhledá další místo ve výkladu. Když mapu přesuneš ručně,
  automatické sledování výkladu se pozastaví. Dalším povelem k zobrazení místa z výkladu
  ho znovu zapneš. Zastavení odpovědi ukončí sledování a mapu můžeš dál procházet.
- **„Miko, zavři mapu.“** Vrátíš se k běžnému záběru a Mika pokračuje v odpovědi.

### Volitelná mapa světa God's Eye View

Pro lokální instalaci mapy spusť v adresáři Miky:

```powershell
.\.venv\Scripts\python.exe scripts/install_visual_tools.py world
```

Instalátor stáhne konkrétní verzi [God's Eye View](https://github.com/bilawalsidhu/gods-eye-view)
a oddělený Node.js 24 do `.local/`. Po povolení online služeb je mapa dostupná v hlavní liště.
Instalátor použije bezpečnostní aktualizace z `data/world_map_dependencies.patch` a vynechá tři
závislosti potřebné pouze pro testy původního projektu. Opětovné spuštění instalátoru použije
stejnou sadu verzí a sestaví mapu znovu. Audit závislostí lze provést příkazem
`npm audit --prefix .local/gods-eye-view`. Stav auditu dne 23. prosince 2026 po opravě byl bez
známých zranitelností.
Spouští se automaticky na místním portu 4173 a řídí se z Miky pomocí dokumentovaného MCP rozhraní
přes stdio a vloženého mapového panelu. Prohlížení mapy využívá veřejná geografická data.
Podrobnosti o dostupných datech, jejich stáří, licencích a volitelných klíčích uvádí mapová aplikace.
Grafický panel se při zavření odpojí; mapový server se ukončí společně s Mikou.
Při běžném přepnutí do jiné aplikace nebo na jinou kartu prohlížeče zůstává otevřený mapový panel
načtený a zachovává aktuální pohled i vrstvy. Při aktivním režimu úspory prostředků se panel odpojí.
Vložená mapa používá hlasové ovládání a rozhovor Miky. Vlastní hlasový asistent a AI chat
God's Eye View se v tomto režimu neinicializují; ruční vyhledávání v mapě zůstává dostupné.

#### Jak Mika vyhledává místa a vybírá mezi shodami

**Ve výchozím nastavení hledá Mika po celém světě.** Když se díváš na Anglii a řekneš
„Miko, ukaž mi Washington“, poloha mapy nedá přednost anglickému městu. Pohled na mapu ovlivní
hledání jen na výslovnou žádost o okolí. Pro ruční hledání můžeš psát přímo do pole v mapě,
které používá vlastní pravidla God's Eye View.

| Co řekneš | Jak Mika hledá |
| --- | --- |
| „Ukaž mi hlavní město USA.“ | Model doplní název hlavního města a zemi. Mezi stejnojmennými sídly má přednost hlavní město. |
| „Ukaž mi New York.“ nebo „Ukaž mi stát New York.“ | U shodného názvu má běžně přednost město. Výslovný požadavek na správní oblast zvýhodní stát nebo region. |
| „Ukaž mi Paříž v Texasu.“ | Mika omezí výsledky podle zadané země a regionu. |
| „Ukaž mi pyramidy v Gíze.“ | Model předá název památky, obec a zemi. Mika zvýhodní odpovídající památku před stejnojmennou službou. |
| „Ukaž mi Václavské náměstí 68 v Praze.“ | Mika ověří ulici, obec a číslo domu včetně variant s lomítkem. Když se liší jazyk názvu obce, zkusí i anglické popisky. |
| „Ukaž mi Washington poblíž středu téhle mapy.“ | Mika pošle Photonu střed aktuálního pohledu a bližší shody dostanou přednost. Když střed není známý, hledá globálně. |

Model převádí volný povel na název a typ místa. Při sledování vyprávění určuje místo podle
aktuální části odpovědi. Souřadnice Mika použije přímo. Pro celé státy má místní seznam
českých a anglických názvů, třípísmenných kódů a souřadnic z Natural Earth a tzdata.

U ostatních míst Mika porovnává výsledky Photon/OpenStreetMap a GeoNames/Open-Meteo.
Pro běžné názvy používá nad výsledky Photonu také výběr podle názvu a regionu z God's Eye View.
Při shodě názvů zohlední požadovaný typ místa, význam sídla a dostupné údaje o počtu obyvatel.
Pokud se zdroje u stejného sídla liší správním dovětkem, Mika zohlední i blízkost jejich souřadnic.
Při výpadku jednoho zdroje může být pořadí jiné. V rozbalovací nabídce nad mapou je vybrané
zobrazené místo. Výběrem další možnosti mapu hned přepneš.

U rozsáhlých památek záleží i na tom, jak zdroj označil jednotlivé body. Při zkoušce
25. prosince 2026 vedl český dotaz „pyramidy v Gíze“ do areálu. Anglické zadání
„Pyramids of Giza, Giza, Egypt“ vybralo vyhlídku. Když chceš konkrétní stavbu, řekni její název,
třeba „Ukaž mi Cheopsovu pyramidu v Gíze“.

**Kde se pravidla upravují**

- [Pokyny pro model](../data/local_tools.json) popisují povel pro mapu, typ místa (`placeType`)
  a hledání v okolí (`nearView`). [Pokyny pro vyprávění](../data/visual_workspace.json) určují,
  jak Mika vybírá místo z odpovědi.
- [Vyhledávání Miky](../mika/world_map.py) připravuje dotaz, ověřuje adresy, řadí výsledky
  a odstraňuje duplicity. [Propojení s God's Eye View](../scripts/world-map-search.mjs)
  využívá stejnou odpověď Photonu. [Seznam zemí](../data/world_map_countries.json) obsahuje
  názvy, kódy a středy států.
- [Ovládání mapy](../web/world-map.mjs) předává střed pohledu při hledání v okolí a zobrazuje
  další možnosti. [Testy vyhledávání](../tests/test_visual_workspace.py) ověřují řazení a adresy.

#### Ovládání mapy a reakce Miky

Po potvrzení zobrazení místa zadaného přes model Mika ve výchozím nastavení řekne „Tady je mapa.“
Repliku i animaci můžeš upravit v **Reakcích na události** u položky **Vizualizace – mapa světa**.
Stejná reakce platí i pro otevření mapy světa bez názvu místa.

Po výslovném povelu během vyprávění se samostatně
zpracovává právě čtený úsek a pokud je geografický kontext jednoznačný, mapa jej zaměří.
Přibližování a oddalování lze ovládat kolečkem nebo hlasovými povely. Vlastní panely God's Eye View
jsou dostupné hned po otevření mapy, včetně **Data Layers** s vrstvami a jejich filtry,
**Visual** s nastavením vzhledu a zdroje mapy a **Provider Settings** (POWER UP) s přístupovými
klíči. Když Mika zobrazuje místo spojené s konkrétním jevem nebo objektem, automaticky zapne
příslušnou datovou vrstvu, pokud je dostupná.

Klíče zadané v panelu poskytovatelů se ukládají do místního souboru chráněného Windows DPAPI.
Po uložení se mapový server restartuje a obnoví poslední pohled. Klíče Google Maps, Cesium ion
a Mapillary používá přímo prohlížeč podle návrhu poskytovatelů. Vrstvy a zdroje vyžadující klíč
jsou bez něj nedostupné; vrstvy s alternativním veřejným zdrojem zůstávají použitelné.
Původ, stáří a dostupnost dat závisí na poskytovateli.

Mika je distribuována pod licencí MIT, která dovoluje také komerční využití jejího kódu.
God's Eye View je volitelná samostatně instalovaná součást určená v současné podobě pro místní
osobní nekomerční používání. Stahuje se přímo od autora; veřejná distribuce Miky obsahuje vlastní
integraci a úpravu závislostí. Kód mapy je pod licencí MIT, podmínky k datům a prostředkům jsou uvedené
v souborech `LICENSE`, `DATA_SOURCES.md` a `THIRD_PARTY_NOTICES.md` v místní instalaci.
Závislosti se instalují přímo z npm podle připnutého lockfile; případné budoucí přibalení celé
instalace vyžaduje zachování jejich licencí, včetně MPL 2.0 a LGPL 3.0 u příslušných komponent.
Zachovej zobrazení autorství v mapě. Podmořské kabely TeleGeography a snímky události Bhote
Koshi mají nekomerční licence. Před případným komerčním využitím mapy je nutné získat příslušná
oprávnění nebo vyřadit omezené datové zdroje a služby. Uživatelé si případné API klíče obstarávají sami; poskytovatelé
mohou vyžadovat registraci, omezovat počet požadavků nebo účtovat využití. Photon je veřejný
geokódovací server bez záruky dostupnosti a bezplatné API Open-Meteo je určené pro nekomerční použití.
Mika opakované výsledky geokódování uchovává v paměti a omezuje frekvenci nových dotazů na každou
z těchto služeb na nejvýše jeden za sekundu z jedné spuštěné instance.
Podmínky: [Photon](https://github.com/komoot/photon),
[Open-Meteo](https://open-meteo.com/en/terms) a
[datové zdroje God's Eye View](https://github.com/bilawalsidhu/gods-eye-view/blob/d2e5075e7addbf9214132bcb3e42492659576121/DATA_SOURCES.md).

### Astronomické vizualizace

Tlačítkem **Astronomie** otevři vizualizaci a v jejím nastavení vyber záložku **Země** nebo
**Slunce**. V pohledu od Země lze nezávisle zapínat magnetické pole, družice a sluneční soustavu.
Pohled od Slunce zobrazuje celou sluneční soustavu a další nastavení neobsahuje. Při přepínání
záložek si pohled od Země pamatuje zaškrtnuté vrstvy. Zvolená záložka a vrstvy se ukládají do
nastavení a obnovují se při dalším otevření Astronomie i po restartu Miky.
Astronomie se prozatím otevírá a ovládá ručně, dokud nebude rozhodnuto o jejím dalším využití.
Další náměty najdeš v [plánech rozvoje](../FUTURE_WORK.cs.md#-rozšíření-interaktivního-vizuálního-prostoru).
Tato zobrazení používají stávající WebGL renderer a úspornou variantu Canvas 2D nezávisle na tom,
zda je vybraný VRM avatar nebo Jarvis. Natočení Země odpovídá aktuálnímu času počítače a přepočítává
se jednou za sekundu podle greenwichského hvězdného času. Pobřežní data jsou přibalená v
`web/assets/jarvis/earth-coastlines.json`; při větším přiblížení používá WebGL podrobnější pobřeží.
Hranice a názvy států i značky hlavních měst se zobrazují od přiblížení 2×, kliknutím na stát otevřeš
jeho detail. Červená značka **Tady jsem** ukazuje povolenou polohu z nastavení profilu.

Levým tlačítkem otáčej pohled, pravým jej posouvej, **Shift + tažení** otáčí v rovině obrazovky
a kolečko mění přiblížení. Po zaměření scény lze použít šipky, **+/-** a **Home**. Tlačítko
**Reset pozice** obnoví výchozí pohled. Perspektivní pohled od Země a ortografický přehled od
Slunce si pamatují samostatné přiblížení, natočení a posunutí po dobu otevření aplikace.

Magnetosféru tvoří 48 siločar podle modelu IGRF-14 pro epochu 2026.0; při větším přiblížení
plynule mizí. Odhady poloh družic na drahách GEO, LEO a MEO využívají aktivní orbitální data
CelesTrak. Při výpadku zdroje se dočasně využijí dříve stažená data. Polohy planet odpovídají
aktuálnímu času počítače a přepočítávají se jednou za minutu, hvězdy tvoří katalogové pozadí.
[Zdroje a způsob výpočtu](../web/assets/jarvis/README.cs.md).

Renderer pozastavuje animace při skrytí a úsporném režimu. Při zavření astronomické vizualizace
uvolní geometrii, shadery a pracovníka pro družice. Grafické ověření lze spustit příkazem
`node scripts/check_visual_workspace.cjs`, případně s parametrem `--world` pro skutečnou mapu světa.

## Stíny a barevné úpravy avatara

Stíny avatara používají ve výchozím nastavení mapu 4096 × 4096 (s omezením podle možností grafiky), přesnější pokrytí postavy a filtrované hrany. Parametry `avatarShadowQuality` lze upravit v `.local/config.json`; distribuční hodnoty jsou v `config.defaults.json`. Vyšší rozlišení zvyšuje nároky na grafickou paměť a vykreslování.

Vedle jasu osvětlení v nastavení Avataru lze upravit kontrast a sytost barev od 0 do 200 %. Hodnota 100 % zachovává původní vzhled; sytost 0 % zobrazuje avatara černobíle. Změny se projeví ihned, ukládají se na serveru a nemění pozadí ani ovládací prvky.
