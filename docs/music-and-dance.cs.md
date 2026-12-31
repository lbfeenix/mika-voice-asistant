# Hudba a tanec avatara

[Přehled dokumentace](../README.cs.md)

## Tanec v telefonu

V nastavení **Telefon s Androidem** zapni sdílení rytmu a na PC spusť analýzu hudby. Telefon
přebírá tempo, fázi a energii jednotlivých pásem. Analýzu na PC ovládáš z počítače.
[Další zdroje a samostatný tanec](mobile.cs.md#na-cestách) vybereš přímo v telefonu.

## Místní MP3 přehrávač

V **Nastavení → Přehrávání hudby** zadej úplnou cestu k základnímu adresáři. Mika na pozadí
vytvoří místní index v SQLite a při běžícím serveru ho kontroluje zhruba po půlhodině.
Tlačítko **Obnovit hudební index** vynutí okamžitou kontrolu. U nových a změněných MP3
Mika načte metadata, smazané soubory z indexu odstraní. Nastavení ukazuje průběh nebo
čas poslední úspěšné obnovy. Během obnovy zůstává k dispozici předchozí index.

V horní liště rozhovoru otevři ikonou not **Hudební přehrávač**. Ve stromu **Složka hudby** rozbaluj
podadresáře šipkami a vybírej je kliknutím na název. Výchozí volbou je základní adresář.
Při řazení názvů jsou speciální znaky včetně podtržítka před číslicemi a číslice před písmeny.
Platí to na začátku i uvnitř názvu.
Pole **Filtrovat podle názvu složky nebo souboru** hledá v indexu i v nerozbalených podsložkách
a funguje bez diakritiky. Rozbalí větve vedoucí ke složkám, jejichž název nebo název některého
souboru odpovídá dotazu. Při prvním indexování můžou být výsledky neúplné. Pokud filtr nenajde
žádnou shodu, strom je prázdný. Vymazáním dotazu zobrazíš běžný strom.
Fronta obsahuje MP3 přímo v právě vybraném adresáři. Názvy souborů se zobrazí hned. Údaje ID3
o skladbě, interpretovi, albu a roce se doplní z indexu.
Zdroj se přepíná záložkami **Místní přehrávač** a **Mediální relace** v hlavičce.
Složky a efekt jsou vlevo, fronta se seznamem skladeb vpravo. Ovládání přehrávání
je nad nimi. V úzkém okně se obě části zobrazí pod sebou.

- Skladbu spustíš ikonou přehrání v jejím řádku. Kliknutím na název rozbalíš podrobnosti.
  Pauza zachová pozici, **Zastavit přehrávání** ji vrátí na
  začátek. K dispozici jsou předchozí a další skladba, posuvník pozice, samostatná hlasitost
  a ztlumení. Zavření popupu přehrávání nepřeruší. **Zastavit vše** ho ukončí.
- Jakmile se hudba spustí, pod hodinami v levém panelu se zobrazí řádek se ztlumením,
  hlasitostí, předchozí skladbou, přehráním a pauzou, zastavením, další skladbou
  a posuvníkem pozice. Nad ovládáním je název přehrávaného souboru. Po najetí na něj
  se zobrazí údaje o skladbě z popupu. Pokud soubor údaje nemá, zobrazí se jeho cesta.
  Řádek funguje i po zavření popupu a zůstane dostupný při pauze. Po zastavení nebo
  dohrání místní fronty se skryje.
- Frontu můžeš řadit podle alba, interpreta, názvu souboru, názvu skladby nebo roku.
  Ikony vedle kritéria přepínají směr řazení a náhodné pořadí. Vyhledávání podle názvu
  nebo interpreta filtruje zobrazení fronty. Skladby lze přesouvat, odebírat a opakovat
  jednotlivě nebo jako celou frontu. Ikona **Načíst znovu** před řazením obnoví strom složek
  a sestaví frontu z aktuálních souborů ve vybraném adresáři, včetně skladeb dříve odebraných z fronty.
- **Ambient** přimíchá déšť nebo jemný šum, **Bilateral** střídavě zeslabuje levý a pravý kanál
  se zadanou intenzitou a rychlostí. **Focus** přitlumí výšky a část středního pásma
  a zjemní hlasité špičky. Výsledek u vokálů závisí na mixu skladby. Efekty se zpracovávají
  v reálném čase a původní soubory se nemění.
- Výchozí povely v češtině jsou **Miko, pusť hudbu**, **Miko, pozastav hudbu**,
  **Miko, pokračuj v přehrávání**, **Miko, další skladba**, **Miko, předchozí skladba**
  a **Miko, zastav přehrávání**. Psané i hlasové varianty se upravují v **Reakcích na události**
  pod názvy začínajícími slovem **Přehrávání**. Pokud prohlížeč vyžaduje první interakci
  pro povolení zvuku, spusť skladbu v popupu.
- Povel **Miko, přehraj mi něco od Mika Oldfielda** hledá v místní knihovně. Při shodě podle
  názvu složky Mika vybere složku a spustí její běžnou frontu od začátku. Pokud složka
  obsahuje skladby jen v podsložkách, otevře první podsložku se skladbami podle řazení názvů.
  Pokud shodu najde až v názvu souboru nebo v poli interpret z MP3 tagů, přehraje nalezenou skladbu.
  Při nejednoznačné shodě nabídne jména, z nichž můžeš vybrat a zopakovat povel s přesnějším jménem.
  V reakci **Přehrávání – podle interpreta** můžeš upravit začátky povelů. Při vyslovení
  nebo napsání povelu připoj za vybranou frázi jméno interpreta.
- Pro tanec zvol **Nastavení → Analýza hudby → Zdroj hudby → Místní MP3 přehrávač** a zapni
  tanec. Analýza čte zvuk před efektem a změnou hlasitosti. Přehrávání a tanec se zapínají
  i vypínají samostatně.

Základní adresář se ukládá do společného nastavení. V použitém prohlížeči si Mika pamatuje,
zda byl přehrávač otevřený, jeho záložku, vybraný adresář, rozbalené položky, hlasitost,
efekty, vyhledávání a nastavení fronty včetně přesunutých a odebraných skladeb. Po obnovení
stránky se načte i naposledy vybraná skladba a její pozice. Místní přehrávání se spustí
až po povelu nebo stisku tlačítka. Pro existující instalaci přidej nové závislosti příkazem
`.\.venv\Scripts\python.exe -m pip install -r requirements.txt` a restartuj server.

## Přehrávače přes mediální relace Windows

Spusť skladbu ve Spotify, SoundCloudu nebo YouTube Music. V popupu **Hudební přehrávač**
otevři záložku **Mediální relace** a vyber přehrávač ze seznamu.
Nabídka **Otevřít** vedle výběru přehrávače otevírá webové verze služeb v prohlížeči.
U relace z prohlížeče pomůže rozlišit přehrávače název skladby nebo interpret. Mika zobrazuje
jen relace, které přehrávače zpřístupní Windows, a povolí tlačítka podle možností vybrané relace.
Pro Spotify se počítá pouze s ovládáním přes mediální relaci Windows.
Ovládání v levém panelu funguje i pro vybranou relaci. Pozice skladby se mění v externím
přehrávači. Hlasitost a ztlumení se nastavují v externím přehrávači nebo ve Windows.

Povely pro přehrání, pauzu, zastavení a přechod mezi skladbami fungují pro místní přehrávač
i vybranou relaci Windows. Hledání podle interpreta používá místní knihovnu.
Volba zdroje určuje, kam Mika posílá základní povely. Po obnovení stránky se obnoví i výběr
relace Windows, pokud relace stále existuje. Přehrávání v externí aplikaci běží nezávisle.
Když externí relace skončí, vyber ji po dalším spuštění znovu.
Pro tanec podle hudby z externí aplikace nastav jako zdroj analýzy **Zvuk počítače přes Windows (WASAPI)**.

## Tanec avatara podle živé hudby

Implementováno v rozhovoru: místní analýza hudby ze čtyř zdrojů (mikrofon, místní MP3 přehrávač, sdílený zvuk a Windows WASAPI),
procedurální tanec s IK nohou a nahrané taneční klipy vybírané podle BPM. K dispozici jsou čtyři intenzity,
tři režimy rytmu pohybu, nastavitelné časování odezvy a společná tolerance BPM; volby se ukládají.
Analýza nevyžaduje STT, LLM, odesílání audia do cloudu ani jeho trvalé ukládání. Zachytávání se vždy spouští výslovně.

**Nastavení → Analýza hudby** nabízí volby zdroje a výstupu zvuku, pohybu avatara, intenzity a rytmu a rozbalovací živou **Diagnostiku hudby**.
Zaškrtávací pole **Zapnout analýzu hudby** v nastavení spouští a zastavuje zachytávání; odškrtnutím lze zrušit i čekající výběr zdroje.
Horní tlačítko bylo odstraněno. **Zastavit vše** kromě rozhovoru uvolní také zachytávání hudby. Dokončí také ruční nahrávku a uvolní připojený testovací mikrofon.
Vedle přepínačů analýzy a pohybu jsou upravitelné zapínací a vypínací fráze, které se automaticky ukládají na server.
Startovací a ukončovací fráze, povely analýzy hudby a povely tance přijímají jednu alternativu na řádek (nejvýše 10 frází po 80 znacích). Oslovení asistenta zůstává jedinou hodnotou. Prázdné řádky se ignorují; vymazání povelu hudby nebo tance jej vypne. Dosavadní jednotlivé fráze fungují dál.

Výchozí místní hlasové/textové povely jsou **Miko, poslouchej hudbu**, **Miko, neposlouchej hudbu**,
**Miko, tanči podle hudby** a **Miko, přestaň tančit** (použij své nastavené oslovení).
Taneční povel zapne pohyb i analýzu; zastavení tance nechá analýzu běžet. Opakovaný zapínací povel zachytávání nerestartuje.
Prázdná fráze příslušný povel vypne. Fráze se shodují jako celek bez ohledu na velikost písmen, diakritiku a interpunkci.
Hlasové povely vyžadují zapnuté naslouchání, textové fungují i bez něj a bez ChatGPT.
Přístup ke zvuku může vyžadovat povolení prohlížeče; pro hlasové spuštění je vhodné zachytávání Windows nebo už povolený mikrofon.
Chyby spuštění se zobrazí na stránce rozhovoru i při zavřeném Nastavení. Měřáky, BPM, energie, pásma a počítadla jsou v **Nastavení → Analýza hudby → Diagnostika hudby**.
Po aktualizaci obnov stránku a otevři **Nastavení → Analýza hudby**.
Pro hudbu v místnosti vyber **Mikrofon vybraný výše** (zařízení zvol v části **Mikrofon a nahrávání**),
pro poslech do sluchátek **Sdílený zvuk karty nebo počítače**. Klikni na **Spustit analýzu hudby** a povol přístup;
u sdíleného zvuku vyber přehrávající zdroj a ve výběru prohlížeče zapni sdílení zvuku.
Firefox zatím poskytuje sdílení obrazovky bez zvukové stopy potřebné pro tento test
([sledovaný problém Mozilly](https://bugzilla.mozilla.org/show_bug.cgi?id=1541425)).
Pro sdílený zvuk otevři stránku v Chrome nebo Edge. Pro zachytávání karty přehrávej hudbu ve stejném prohlížeči;
pro jiné aplikace ve Windows vyber celou obrazovku a zapni sdílení systémového zvuku, pokud je nabízené.
Aplikace žádá o systémový zvuk jako doporučení; dostupné zdroje nadále určuje prohlížeč
([MDN](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia)).
Panel vysvětlí, když vybraný zdroj vrátí jen obraz, a toto nevyužité sdílení uvolní.
Skrytí karty, minimalizace okna ani ztráta focusu nevypínají zachytávání hudby,
a to ani během výběru zdroje. Prohlížeč může na pozadí pozastavit vykreslování;
po návratu pokračuje analýza a tančení bez nového spuštění či výběru sdíleného zvuku.
Sleduj zpracované snímky, dobu analýzy, vstupní dBFS, energii a relativní ukazatele frekvenčních pásem.
Tempo a důvěra se objeví po několika pravidelných nástupech; pomlčka znamená, že zatím není použitelný odhad tempa.
I při tichu přibývají zpracované snímky, takže rostoucí počítadlo potvrzuje běžící analýzu.
**Zastavit analýzu hudby**, ukončení sdílení v prohlížeči nebo opuštění stránky uvolní vstup a vynuluje údaje.
Analýza hudby nespouští rozpoznávání řeči; podrobná diagnostika je v **Nastavení → Analýza hudby → Diagnostika hudby**.
Pro vyzkoušení pohybu zapni **Pohyb avatara podle hudby** a po zavření Nastavení sleduj avatara v rozhovoru.
Vyber intenzitu **Jemná**, **Normální**, **Výrazná** nebo **Velmi výrazná** (0,5×, 1×, 1,5×, 2×).
V části **Rytmus tance** vyber **Na každý druhý beat (pomaleji)** pro dosavadní styl nebo **Na každý beat** pro dvojnásobnou rychlost pohybu.
**Automaticky** používá v energických pasážích s jasným beatem vždy každý beat; náhoda zde pomalejší rytmus nezapne. Každý druhý beat se vybírá pouze při zklidnění hudby nebo v pasážích bez jasných beatů, kde se používá častěji a déle. Energii porovnává s předchozím průběhem, takže samotná nižší hlasitost nahrávky neznamená pomalý tanec. Volbu zvažuje po osmi beatech průběžné pohybové mřížky; pomalejší úsek při rozpoznaném rytmu trvá nejvýše osm beatů. V souvislé klidné pasáži bez jasných beatů se každý druhý beat podrží bez časového omezení, aby se rychlosti opakovaně nestřídaly. Změnu bez návratu beatů vyvolá až alespoň 50% nárůst vyhlazené energie oproti začátku pomalejšího úseku, který přetrvá nejméně 1,5 sekundy; drobné kolísání a krátké špičky se ignorují. Před dalším zpomalením následuje nejméně šestnáct beatů běžného tance, bez jasného beatu osm. Návrat výrazných beatů pomalejší režim ukončí ihned, bez čekání na konec úseku; fáze pohybu zůstává plynulá. Bez čerstvého vstupu a při přednostní akci se nové změny nevybírají.
Výchozí je **Na každý beat**; výslovně uložená pomalejší volba zůstane zachována. Přepnutí rytmu zachovává aktuální fázi pohybu a nechává zachytávání zvuku běžet;
nemění odhadované BPM. Rytmus i intenzitu lze při testu měnit nezávisle.
Povolení pohybu, intenzita a rytmus se ukládají do nastavení serveru. Zdroj hudby a nativní zvukový výstup
se ukládají v tomto prohlížeči spolu s ostatními volbami zařízení. Po obnovení se načtou všechny hudební volby;
při chybějícím výstupu se použije výchozí výstup systému, uložená volba se zachová pro opětovné připojení.
Obnovení nastavení nikdy nespouští zachytávání: zapni **Zapnout analýzu hudby**, použij místní povel nebo v Nastavení stiskni **Spustit analýzu hudby**. Vypnutí **Pohyb avatara podle hudby** uloží pohyb jako vypnutý.
Samotná analýza avatara nemění; samotný přepínač pohybu zachytávání nespouští, taneční povel zapne obojí.
Vypnutím **Pohyb avatara podle hudby** zastavíš pouze pohyb, zastavením analýzy ukončíš obojí. **Zastavit vše** také ukončí zachytávání hudby, ale zachová volbu pohybu.

### Hotové funkce a pohyby při tanci

Běžný tanec vzniká průběžně z živého zvuku, bez předem nahrané choreografie. Současnou podobu uživatel kladně posoudil, včetně střídání pat, dvojitých akcentů rameny, sekvencí a reakce na klidné/energické pasáže. Vizuální doladění na dalších postavách a ověření na další hudbě pokračuje.

Mika při běžném tanci kombinuje tyto pohyby:

- **Trup:** pohupování páteře a hrudníku do stran, jemné otáčení hrudníku a drobné předklony v rytmu.
- **Hlava:** jemné rytmické přikyvování, náklony a pootočení navázané na pohyb těla.
- **Ramena:** střídavá práce ramen a při dostatečně výrazné hudbě občasný dvojitý pulz oběma rameny.
- **Paže a lokty:** střídavé pohyby paží, malé protisměrné výkyvy dopředu/dozadu v ramenou a natočení předloktí dopředu až lehce k sobě. Předloktí jsou také mírně sklopená dolů.
- **Zápěstí a prsty:** plynulé natočení dlaní a lehké přivírání prstů i palců do volné pěsti; při zastavení návrat do uvolněné pózy.
- **Pánev a kolena:** přenášení váhy, jemné pohupování a otáčení kyčlí a měkké rytmické podřepy se zaobleným obratem dole.
- **Postoj a chodidla:** plynulé mírné rozšíření postoje a střídavé zvedání pat s opřenými špičkami; druhé chodidlo zůstává celé na zemi. Mezi zdvihy jsou páry s oběma chodidly plně opřenými.

Součástí tance je jemná asymetrie paží: jedna pohyb zvýrazní a druhá jej doprovází, po několika párech se vystřídají. Pohled samostatně vybírá mezi skutečnými polohami rukou, uživatelem (kamerou náhledu) a směrem rovně vpřed, s delšími náhodnými výdržemi. Tato vrstva nepřidává naklánění hlavy do stran; používá pouze směr pohledu a pootočení/sklopení hlavy. Respektuje přepínač sledování kamery a přednost gest či nahraných klipů. Hrudník se jemně otáčí proti pánvi s malým fázovým zpožděním; nohy a jejich opora se nemění. Uživatel 18. listopadu 2026 potvrdil, že pohledy, asymetrie paží i protipohyb hrudníku jsou v pořádku; další doladění rozsahu a časování nyní není požadováno.

Sekce `expression` v `web/dance-motifs.json` nastavuje `armAsymmetry` (výchozí 0,22), `handLook` (0,7), `pairsPerSide` (2), `torsoCounterTurn` (0,14 radiánu na jednotku síly těla) a `torsoLag` (0,2 radiánu pohybové fáze). Změna vedoucí strany trvá dva celé levopravé páry. Časování pohledu je nezávislé na vedoucí paži a hudební fázi. Nula vypne příslušný doplněk; prázdná nebo chybějící sekce všechny tři vypne. Hodnoty katalogu se načítají při sestavení balíčku avatara (`npm run build:avatar`); po změně obnov stránku.

Hotové je také řízení a skládání pohybů:

- Čtyři datově definované motivy (pohupování, paže, ramena, paty) se střídají po čtyřech levopravých párech, s variantami krátkých sekvencí a plynulými přechody.
- Rozsah reaguje na energii, frekvenční pásma, intenzitu a důvěru v tempo. Klidnější pasáže tlumí hlavně paty a podřepy, energičtější je znovu rozvíjejí; nejde o rozpoznávání slok nebo refrénů.
- Tři rytmické režimy a čtyři intenzity lze měnit za běhu. Paměť tempa překlene nejistotu a tiché hudební přestávky podle nastaveného podržení a zeslabování; zastavení zachytávání nebo ztráta čerstvého vstupu tanec ukončí. Průběžný odhad z kolísání energie může dodat BPM i bez detekovaných nástupů, ale sám neurčuje fázi beatu.
- Dvoukostní IK nohou zachovává délky kostí a kontakt s podlahou; u postav bez použitelných špiček se paty nezvedají.
- Nahrané taneční klipy se vybírají podle BPM, časují na odhadovaný beat, přizpůsobují rychlost tempu a prolínají přímo s běžným tancem. U vlastních klipů je dostupný experimentální lokální odhad BPM z pohybu s ručním převzetím výsledku.
- Zachytávání z mikrofonu, sdíleného zvuku nebo výstupu Windows, místní hlasové/textové povely, diagnostika a ukládání tanečních voleb jsou implementované; podmínky a ovládání jsou popsané výše a níže.

Běžný tanec záměrně zůstává na místě: boční kroky, ťuknutí vpřed a zvedání celých chodidel uživatel pro tento styl odmítl a výchozí katalog je má vypnuté. Paty s opřenými špičkami zůstávají součástí tance.

Pohled se také občas na chvíli ustálí rovně před Miku, vodorovně ve směru natočení pánve, nezávisle na poloze kamery. Tyto chvíle se plynule střídají s pohledy k rukám a uživateli. Parametr `expression.forwardLook` určuje sílu tohoto doplňku (výchozí 1, nula nebo chybějící hodnota jej vypne). Stejně jako ostatní taneční pohledy respektuje sledování kamery a přednost jiných animací; nepřidává naklonění hlavy do stran.

Taneční pohled nyní používá `expression.mood.gaze`: `targets` definuje váhy směru k rukám se znaménkem a směru vpřed, `holdSeconds: [4, 12]` podrží pohled vpřed a na uživatele na 4–12 sekund; jednotlivé cíle do strany dolů k rukám mají vlastní `holdSeconds: [2, 6]` na 2–6 sekund a `transitionSeconds: [1.4, 2.6]` určuje plynulý přechod. Stejný cíl se nevybere dvakrát za sebou. `expression.mood.face` přidává občasný jemný úsměv a přivření očí: neutrální intervaly 9–22 sekund, výraz na 4–12 sekund, sílu úsměvu 0,18–0,38 a přivření očí 0,12–0,3. `expression.mood.closedEyes` samostatně přidává občasné úplné zavření očí po neutrálních intervalech 18–38 sekund, s výdrží plně zavřených očí 2–6 sekund a plynulým zavřením i otevřením za 0,8–1,2 sekundy. Úplné zavření se s přivřením skládá pomocí silnější hodnoty. Časování je nezávislé na BPM. Mimika respektuje přepínač emocí, řeč, gesta a přednost nahraných i stavových animací; běžné mrkání zůstává aktivní. Chybějící nebo prázdné sekce nálady příslušné doplňky vypnou. Uživatel 18. listopadu 2026 potvrdil vzhled i časování občasných úsměvů, přivírání a úplného zavírání očí jako vyhovující.

Sekce `styles` v `web/dance-motifs.json` přidává trvalejší varianty horní poloviny těla: vyváženou, s důrazem na paže, s důrazem na ramena a uvolněnou. Přehrávání začíná vyváženě. Profil zůstává aktivní nejméně 180 sekund slyšitelného tance. Teprve následná pauza alespoň šest sekund bez slyšitelného vstupu dovolí při návratu hudby vybrat jiný profil. Při souvislé hudbě samotné uplynutí tří minut profil nemění. Dřívější dlouhé pauzy se neodkládají na později; krátké pauzy zachovají profil i nasčítaný čas. Stejný profil se nevybírá bezprostředně po sobě a síly pohybu se prolínají šest sekund. Profily mění důraz paží, ramen a protipohybu hrudníku; zachovávají BPM, pohyby hlavy, kontakt chodidel, podřepy, rytmický režim i zvolenou intenzitu. Řeč, přednostní akce a skrytí avatara časovač pozastaví; výslovné vypnutí resetuje relaci. `intervalSeconds`, `pauseSeconds`, `transitionSeconds` a `profiles` jsou upravitelná data; prázdný nebo chybějící seznam profilů obměny vypne. Tyto varianty nevyjímají pohyby z nahraných klipů. Uživatel 18. listopadu 2026 potvrdil tyto profily i jejich obměnu po dostatečně dlouhém tanci a následné pauze jako vyhovující.

### Krátké taneční odpovědi a výdrže

Mika nyní občas předvede dva krátké akcenty ramenem a paží na jedné straně a v následujícím levopravém páru je zopakuje na druhé straně o něco výrazněji. Při další takové sestavě začne opačnou stranou. Mezitím pokračuje běžný tanec; nejde o reakci na uživatelovo gesto ani rozpoznání hudební fráze.

Samostatně občas přibližně na jednu dobu podrží aktuální pózu paží a trupu. Náběh i uvolnění jsou plynulé, hlava a pohled zůstávají samostatné a nohy, pánev i podřepy dál pracují v rytmu. Při zeslabování tance se zeslabí i zachycená póza; přednostní akce ji uvolní. Slabý pohyb, nejistý rytmus nebo klidná pasáž nespouštějí nové výdrže. Vzhled obou doplňků ještě čeká na uživatelské posouzení.

V `web/dance-motifs.json` sekce `phrasing.response` určuje opakování odpovědi: `everyPairs: 8`, první začátek `afterPairs: 4`, sílu `amplitude: 0.07` a zesílení odpovědi `answerGain: 1.15`. Sekce `phrasing.hold` má `everyPairs: 16`, první začátek `afterPairs: 10` a délku `beats: 1`. Páry používají zvolený rytmus tance, délka výdrže se počítá v beatech aktuálního tempa pohybu. Nulové `everyPairs` vypne odpovídající doplněk; prázdná nebo chybějící sekce jej také vypne. Po změně katalogu sestav balíček avatara a obnov stránku.

### Jak se pohyby skládají a přizpůsobují hudbě

Procedurální vrstva pohupuje páteří/hrudníkem, přidává akcenty hlavou a střídá pohyby paží.
Paže se v ramenou také drobně střídavě otáčejí dopředu a dozadu, aby se v rytmu pohybovaly lokty. Přidaný výkyv má nejvýše 5° na každou stranu a slábne se silou tance.
Čtyři motivy v `web/dance-motifs.json` střídají pohupování, výraznější práci paží, ramen a střídavé zvedání pat. Běžný tanec je na místě: nezvedá celá chodidla ani nedělá boční či přední kroky.
Při zvedání pat se chodidlo otáčí kolem kalibrovaného bodu špičky; protinatočení prstové části ji udržuje vodorovně a opřenou, druhé chodidlo zůstává celé na zemi.
Postavy bez použitelných kostí špiček zachovají ploché došlápnutí místo odhadu neznámého kontaktu.
Jednou za čtyři celé pohybové páry může při dostatečné síle a jistotě rytmu proběhnout jemný dvojitý akcent oběma rameny.
Dva krátké plynulé pulzy nezrychlují pohyb hlavy ani podřepy; slabá hudba je nespouští. Četnost a síla jsou v části `accents` stejného katalogu; prázdná část nebo `pairs: 0` akcenty vypne.
Motiv se mění po čtyřech celých levopravých párech; parametry paží, ramen a kroků se plynule prolínají.
Pole `patterns` u motivů určují krátké sekvence celých párů; v běžném tanci střídají zvedání pat s plně opřenými chodidly.
Při dalším průchodu katalogem se použije další varianta vzoru. Nula v páru nechá obě chodidla opřená, ale horní část těla dál tančí; prázdné `patterns` kroky daného motivu vypne.
Sekce `passages` porovnává vyhlazenou energii s pomalu se měnící referencí předchozí hudby, ne pouze s pevnou hlasitostí nahrávky.
Při zklidnění se výrazně zmenší zdvihy pat a podřepy, ramena a paže pokračují jemněji; při návratu energie se rozsah plynule obnoví.
Reakce má výchozí časovou konstantu jednu sekundu, reference zesílení tři sekundy a zeslabení 45 sekund, takže jednotlivé beaty nepřepínají styl.
Jde o reakci na změny energie, nikoli rozpoznávání sloky, refrénu nebo žánru. `passages: null` zachová původní škálování podle energie bez této další adaptace.
Pánev přenáší váhu mezi opřenými chodidly; při zdvihu paty zůstává špička na zemi.
Energie určuje rozsah, basy a výšky ovlivňují ramena a paže; nejisté tempo nebo ticho zdvihy pat postupně potlačí.
Katalog odděluje obsah od kódu: lze měnit motivy i počet párů bez úprav algoritmu; prázdný seznam zachová pohupování bez kroků.
Základní násobitel pohybu horní části těla je 1,5, s vyhlazenými akcenty nástupů a zeslabením podle důvěry.
Kyčle se jemně pohupují a otáčejí, pánev klesá do ohýbání kolen podle rytmu a chodidla plynule přecházejí do mírně širšího postoje.
V pomalejším stylu probíhá každý podřep přes dva beaty a celý levopravý pár přes čtyři beaty.
Režim na každý beat provádí stejný vzor dvakrát rychleji: jeden beat na podřep a dva beaty na pár.
Oba zachovávají širší, měkce zaoblenou spodní polohu a tlumenou odezvu přizpůsobenou vybrané rychlosti pohybu.
V základním pohupování mají výkyv a natočení společnou fázi; při zvedání pat se výkyv přizpůsobuje opěrné noze.
Základní zrcadlený rytmus paží a společný vzorek energie/pásem pro každý pár vyvažují obě poloviny mimo přechody mezi motivy; nová asymetrie záměrně střídá vedoucí paži přes více párů.
Nesouvisející klidový pohyb těla se při tanci utlumí. Tiché pasáže obejdou podržení parametrů páru.
Akcenty detekovaných nástupů ovlivňují horní část těla místo prudkého stlačení pánve dolů.
Pro zobrazení pohybu nohou vyber **Celá postava** v nastavení **Záběr**.
Energie řídí rozsah, frekvenční pásma ovlivňují akcenty a paže a dostatečně jisté BPM postupně srovnává časování pohybů.
Předloktí se s rostoucí silou tance (energie, intenzita a důvěra v tempo) natáčejí v loktech dopředu a mírně k sobě, na obou stranách nejvýše o 110° z výchozího směru do stran.
Dlaně se v zápěstích také natáčejí kolem osy předloktí podle síly tance. Oproti původnímu natočení nahoru se pootočení přibližně o 10° ubírá: pravý palec míří více doprava, levý doleva. Korekce nabíhá s natočením loktů; celkový limit je 45°.
Zesílení loktů je 3,0 a zápěstí 1,35 násobku síly tance, se samostatným vyhlazením (0,12 sekundy pro lokty, 0,16 pro zápěstí).
Rychlost změny natočení loktů je omezená na 2 radiány za sekundu, aby větší rozsah nezpůsoboval prudké pohyby při náběhu nebo zeslabení.
Při běžné síle tance míří předloktí přibližně dopředu až lehce dovnitř; celkový limit natočení zápěstí je 45°.
Prsty se při tanci navíc mírně přivírají do volné pěsti, včetně jemného pokrčení palců. Sevření plynule nabíhá s lokty a při zastavení se vrací do uvolněné výchozí pózy.
Předloktí se navíc v loktech sklápějí přibližně o 10° dolů při zachování vodorovného směru; sklopení plynule nabíhá s natočením loktů a při utlumení mizí.
Vyhlazená důvěra v tempo kvadraticky škáluje parametry pohybu od 8 % při nulové důvěře do 100 % při plné důvěře,
včetně rozsahu horní části těla, pohybu kyčlí, hloubky podřepu a šířky postoje.
Spolehlivý odhad (důvěra alespoň 50 %) se při poklesu důvěry při výchozím nastavení podrží deset sekund, včetně částečného poklesu.
Potom jeho síla klesá podle křivky ve tvaru S: zpočátku pomalu, uprostřed rychleji a na konci opět pomalu. Při výchozích hodnotách nepotvrzené tempo nadále vyprší po třiceti sekundách.
Oscilátor po dobu podržení drží zapamatované BPM a při nejisté fázi pokračuje vlastním časováním. Po podržení se spolu s rozsahem pohybu plynule snižuje také tempo tance směrem ke 40 BPM, podle stejné křivky ve tvaru S. Například ze 120 BPM se při výchozích hodnotách po desetisekundovém podržení cílová rychlost dostane přibližně na 103 BPM za dalších šest sekund, na 80 BPM za deset sekund a na 42 BPM za osmnáct sekund. Vyhlazování pohybu přidává malé zpoždění. Po vypršení paměti zůstává pomalé zbytkové pohupování; slabý nepotvrzený odhad je znovu nezrychlí. Nový spolehlivý rytmus rychlost plynule obnoví a znovu srovná fázi bez skoku v póze. Jde pouze o tempo procedurálního pohybu: naměřené BPM v diagnostice ani časování nahraných klipů se tím nepřepisují. Ticho a ztracený vstup nadále pohyb utlumí až do zastavení.
Velmi tiché i zcela tiché hudební pauzy používají nastavené podržení tempa a zeslabování, dokud pokračuje zachytávání.
Tanec během tiché pauzy zachovává poslední slyšitelnou energii; naměřená energie a BPM se nemění.
Ticho samo tanec nespustí bez dříve potvrzeného tempa. Historie tempa vyprší podle nastaveného podržení a zeslabování.
Paměť vymaže také ztracený/zastaralý vstup nebo zastavení zachytávání. Nově potvrzená změna tempa nahradí uložený odhad.
Čerstvý spolehlivý odhad (alespoň 60 %) využívá rychlejší, stále plynulý náběh.
Rozběh se vyhlazuje podle nastaveného času náběhu. Nejisté/zapamatované odhady zachovávají jemnější rozběh.
Následující společné hodnoty v **Analýze hudby** se ukládají automaticky a platí bez restartu zachytávání:

Volba **Náhodné otáčení při tanci** pomalu natáčí celého avatara včetně chodidel a nahraných tanečních klipů nejvýše o 30° na každou stranu vůči výchozímu směru. Body obratu se střídají mezi stranami v náhodném rozsahu 5–30°, přesun při plné síle trvá 10–18 sekund a výdrž v bodě obratu 1–5 sekund. Pohyb má pozvolný rozjezd i zastavení. Rychlost otáčení klesá se silou skutečného tanečního pohybu a jeho tempem; při nepatrném tanci nebo pomalých pasážích se natočení podrží bez dalšího otáčení či návratu dopředu. Při zesílení tance plynule pokračuje z téhož místa. Při vypnutí volby, skončení tance nebo přednostní akci se natočení plynule vrací dopředu; skrytí nebo výměna avatara je vynuluje. Checkbox je výchozí vypnutý a jeho stav se ukládá automaticky.

Změny zdroje animace se prolínají z poslední zobrazené pózy po dobu 1 sekundy, včetně ztráty BPM, ticha a přerušení. Importované klipy mají náběh a doběh nejvýše 1 sekundu (méně u krátkých nebo zrychlených klipů); ruční zastavení trvá 1 sekundu. Opakované klipy mají jednu společnou obálku přes celou sérii: každý náběh/doběh trvá čtvrtinu délky série, omezenou na 0,5–1 sekundu a nejvýše polovinu délky série. Klip dlouhý 0,77 sekundy přehrávaný dvakrát má tedy náběh i doběh 0,5 sekundy. Hudební taneční klipy se touto obálkou prolínají přímo s průběžně běžícím procedurálním tancem, včetně nohou a pánve: bez mezikroku přes idle pózu a bez nového náběhu tance po skončení klipu. Vestavěná gesta mají obálky 0,5 nebo 1 sekundu. Přechody kamery zůstávají 2 sekundy. Uložené uživatelské časování tance se zachovává.

| Časování | Výchozí hodnota | Rozsah |
|---|---|---|
| Podržení tempa při ztrátě rytmu | 10 s | 0–60 s |
| Zeslabování po podržení tempa | 6 s | 0,1–30 s |
| Náběh tance | 0,5 s | 0,1–5 s |
| Zastavení tance | 1 s | 0,1–60 s |

Podržení/zeslabování platí pro nejisté tempo i velmi tiché nebo zcela tiché hudební pauzy. Zastaralý vstup a zastavení zachytávání mažou historii.
Každý spolehlivý zvukový snímek obnovuje podržení tempa, i když má nižší jistotu než dřívější maximum. Podržení začíná od posledního spolehlivého snímku, nikoli od nejsilnějšího odhadu.
Zastavení tance řídí doběh po vypnutí tance nebo analýzy či ztrátě čerstvých zvukových snímků. Nenahrazuje podržení/zeslabování při hudebních pauzách. Úpravy časování se ukládají už při psaní; neplatná hodnota zobrazí při opuštění políčka validační hlášení.
Zeslabování škáluje délku přechodu ve tvaru S, neurčuje délku klipu. Přechod trvá (20/6) × zeslabování a má na obou koncích nulovou strmost; konečné vypršení paměti zůstává podržení + (20/6) × zeslabování. Hodnota zeslabování 6 sekund tedy znamená 20sekundový přechod po podržení. Uložené hodnoty časování se nemění.
Náběh/zastavení jsou přibližné časy odezvy běžného tance; tlumení kloubů a prolínání póz zůstává aktivní.
Zastavení nahraných klipů spuštěných hudbou používá nastavenou dobu zastavení. Potvrzené přednostní akce je mohou přerušit okamžitě.
Bez nedávného spolehlivého odhadu zůstává jen drobný zbytkový pohyb i při intenzitě **Velmi výrazná**.
Panel analýzy nadále ukazuje naměřené BPM/důvěru; stav **Pohybuji se podle zapamatovaného tempa.** u avatara označuje dopočítávání.
Ticho nebo zastaralé zvukové snímky pohyb plynule utlumí.
`web/avatar-music-legs.mjs` řeší obě nohy pomocí dvoukostní IK po běžném prolínání póz.
Při pohupování a podřepu zachovává délky kostí i kalibrovanou výšku/orientaci chodidel.
Každé chodidlo se při rozšíření postoje posune ven nejvýše o 4,5 % délky nohy, obvykle několik centimetrů;
při utlumení pohybu se postoj opět zúží. Pohyb se přizpůsobuje naměřené délce nohou.
Modely bez úplných řetězců nohou zachovají pohyb horní části těla bez posunu pánve.
Výchozí katalog má boční/přední posuny a zdvih celého chodidla nulové. Při zvednutí paty IK mění natočení i polohu kotníku kolem pevné špičky; druhá noha zůstává opřená.
Zvedání celých nohou a kroky jsou vyhrazené pro případnou samostatnou komplexnější choreografii, nikoli tento tanec na místě.
Delší choreografie a vizuální doladění na dalších postavách zůstávají další prací.
Vrstva je nezávislá na **Klidovém pohybu těla** a má vlastní výslovné zapnutí.
Ruční/VRMA/testovací animace, výslovně spuštěné ruční nahrávání, příprava/přehrávání řeči a generování odpovědi mají přednost;
pohyb podle hudby potom plynule pokračuje, pokud je zapnutý a přichází čerstvý slyšitelný vstup.
Náhodné klidové animace jsou při zapnutém pohybu podle hudby pozastavené. Čekání na oslovení ani nepotvrzený zvuk mikrofonu
pohyb podle hudby neblokují: samotná hudba může spustit zachytávání řeči či místní přepis ještě před rozpoznáním oslovení.
Potvrzené povely animací a zpracování odpovědí mají nadále přednost a tanec po nich pokračuje.
Stav u avatara vysvětluje pozastavení a čekání na zvuk. Avatar mimo viditelnou oblast nebo vypnutý avatar se neanimuje;
posunutí stránky k avatarovi vrstvu obnoví bez přehrávání starých rytmů. Skrytí stránky může pozastavit vykreslování, ale zachytávání hudby zůstává aktivní.
Pohybová vrstva je v `web/avatar-music.mjs`, připojená místními událostmi `hlas:music-state` a `hlas:music-features`.

Po celou dobu běžící analýzy hudby se náhodné animace při nečinnosti nespouštějí, ani v tichu nebo při vypnutém pohybu podle hudby.
Spuštění analýzy přeruší i právě běžící animaci při nečinnosti; po zastavení analýzy začne nový interval nečinnosti.
Ruční spuštění, hlasové povely a situační animace při komunikaci mají nadále přednost.

**Nahrané taneční animace:** v knihovně Avatara rozbal nesystémovou animaci, zapni **Taneční animace**,
zadej **BPM animace** (30–300, lze i desetinné hodnoty). Změny se ukládají automaticky; vypnutí tance zachová její BPM pro pozdější použití.
U vlastních nahraných klipů lze použít **Odhadnout BPM z pohybu**. Experimentální lokální analýza sleduje rychlost i polohu chodidel, pánve a rukou v původním klipu (nejvýše prvních 60 sekund). Vedle pravidelných smyček hledá rytmus v překrývajících se šestisekundových úsecích, odstraňuje pomalý posun a porovnává opakovanou podporu více kloubů; celá choreografie se nemusí opakovat. Náhodná shoda v jediném úseku nestačí. Lokální návrhy zůstávají předběžné; skutečné taneční klipy nyní pokrývají regresní testy, nikoli ověření tempa původní hudby. Nabídne BPM a alternativy polovičního/dvojnásobného tempa; pole se změní a automaticky uloží až tlačítkem **Použít … BPM**. Ruční hodnoty ani prázdné BPM samotná analýza nepřepisuje. Síla opakování není pravděpodobnost správného tempa původní hudby. Krátké či nepravidelné klipy mohou zůstat bez odhadu; slabé návrhy ověř náhledem a blikajícím ukazatelem BPM. Analýza nepotřebuje hudbu ani přístup k síti, nemění živou postavu a zatím neurčuje první beat uvnitř klipu.
Je zde jediný taneční checkbox; **Používat při nečinnosti** ani **Povolit automatické animace** nejsou pro přehrávání do hudby nutné.
Musí běžet analýza hudby i **Pohyb avatara podle hudby**, se slyšitelným vstupem a dostatečně jistým živým tempem.
Plánovač rovnoměrně vybírá z vhodných nahraných klipů a neopakuje poslední klip, pokud existují alternativy.
**Analýza hudby → Tolerance BPM tanečních animací (± %)** nastavuje společnou toleranci všech nahraných tanečních klipů:
0–50 %, výchozí 10 %, s automatickým ukládáním na server a dostupností v Nastavení. Rozdíl se měří vůči
BPM animace: 120 BPM při 10 % přijme hudbu od 108 do 132 BPM. Nula vyžaduje přesnou shodu tempa.
Změna tolerance platí okamžitě, včetně ověření načítaných/přehrávaných klipů spuštěných hudbou.
Používá stávající minimální/maximální interval nečinnosti jako náhodnou pauzu před prvním klipem a po dokončení každého klipu.
Platí také vlastní **Minimální odstup opakování**, se společnou historií ručního i ostatního automatického přehrávání.
Další nastavení pravděpodobnosti ani četnosti se nepřidává. Mezi klipy nebo bez vhodného klipu pokračuje běžný tanec podle hudby.
Rychlost přehrávání se při spuštění klipu nastaví podle odhadovaného BPM; **Na každý druhý beat** ji sníží na polovinu. Změna stylu vrátí běžný pohyb
před naplánováním dalšího klipu. Načtený klip začne na následujícím odhadovaném beatu; jeho první autorský beat by měl být v čase nula.
Nadále platí počet opakování a korekce výšky. Samotné BPM neopraví nenavazující smyčku ani nenajde první beat uvnitř klipu.
Ztišení/zastaralý vstup, vypnutí tance/analýzy, výrazná změna tempa, skrytý avatar a přednostní akce uvolní klipy spuštěné hudbou.
Ruční přehrávání zachovává původní rychlost a zastavení hudby jej neruší.

Zdroj **Zvuk počítače přes Windows (WASAPI)** funguje, i když jsou Mika i hudba ve Firefoxu.
Vyber tento zdroj, zvol sluchátka/reproduktory, na kterých skutečně hraje hudba (nebo výchozí výstup systému), a spusť analýzu.
Sdílení obrazovky není potřeba. **Obnovit zvukové výstupy** znovu načte zařízení po připojení sluchátek nebo změně zařízení.
Výchozí výstup se určí při spuštění zachytávání; běžící zachytávání na něm zůstane až do zastavení.
Zahrnuje veškerý zvuk vybraného výstupu včetně oznámení a hlasu Miky.
U existující instalace spusť `.\.venv\Scripts\python.exe -m pip install -r requirements.txt` a potom restartuj server.
Také `setup.cmd` instaluje závislost `PyAudioWPatch==0.2.12.9`, pouze ve Windows.

`music_capture.py` zachytává zvuk Windows v paměti a do prohlížeče posílá jen RMS, vzorkovací frekvenci, čas relace a omezené spektrum.
`web/music-native.mjs` je předává stejné místní analýze parametrů jako vstupy prohlížeče.
Současně je povolené jedno nativní zachytávání; jiná karta nemůže číst ani zastavit relaci jejího vlastníka.
Odvozené hudební parametry přicházejí jedním trvale otevřeným HTTP streamem NDJSON namísto opakovaných požadavků na snímky, bez WebSocketů. Snímky zachovávají pořadí a čas zachycení. Zastavení/opuštění stránky přeruší stream a odešle požadavek na uvolnění; odpojený nebo zablokovaný stream uvolní vstup, se záložní pětisekundovou platností relace.
Adaptér Windows používá [WASAPI loopback](https://learn.microsoft.com/en-us/windows/win32/coreaudio/loopback-recording).
Registr poskytovatelů v `MusicCapture` a směrování v `web/music-sources.mjs` umožňují další nativní zdroje bez změny analýzy či panelu.
Budoucí poskytovatel pro Linux může využít monitorovací zdroj PulseAudio nebo zachytávání výstupu PipeWire
([PulseAudio](https://wiki.freedesktop.org/www/Software/PulseAudio/FAQ/), [příklad PipeWire](https://github.com/PipeWire/pipewire/blob/master/src/examples/audio-capture.c));
zachytávání pro Linux zatím není implementované a rozhraní nenabízí funkční linuxovou možnost.

Analytická vrstva je v `web/music-analysis.mjs`, vstup prohlížeče v `web/music-input.mjs` a panel v `web/music-ui.mjs`.
Zachytávání se nespouští automaticky. `MusicInput.start('microphone', {deviceId})` nebo `start('shared')`
musí vyvolat výslovná akce uživatele; `stop()` uvolní stopy i zvukový kontext.
Sdílený vstup vyžaduje výběr zdroje v prohlížeči a zvukovou stopu; zdroj bez sdíleného zvuku je odmítnut.
Sdílená obrazová stopa zůstává po dobu zachytávání aktivní, její snímky se však nečtou.
Dosavadní uživatelské ověření potvrdilo mikrofon a Windows WASAPI. V Chromu fungovalo zachytávání při výběru aplikace
nebo celé obrazovky, nikoli vybraného okna YouTube; sdílení obrazovky ve Firefoxu neposkytlo použitelnou zvukovou stopu.
Jde o dosavadní výsledky konkrétních zkoušek; další kombinace prohlížečů a zařízení vyžadují ověření.

`sample()` vrací místně odvozené parametry, případně `null` při neaktivitě, pozastavení nebo opakovaném čtení stejného zvukového času.
Parametry obsahují čas v sekundách (zvukový kontext prohlížeče nebo nativní relace), RMS, vyhlazenou energii (0–1), ticho,
relativní výkon basů/středů/výšek, kandidáty rytmických nástupů, předběžné BPM, důvěru (0–1) a fázi rytmu (0–1 nebo `null`).
Odhad tempa v `web/music-tempo.mjs` kombinuje vážené rytmické mřížky s autokorelací průběžných obálek nástupů
v `web/music-periodicity.mjs` (basy, 100–250 Hz a celé pásmo). Nezávislé detektory pásem brání tomu,
aby výrazný zvuk ve výškách potlačil následující basový nástup. Normalizovaná periodicita a široká, měkká preference kolem 120 BPM
pomáhají rozlišit soupeřící rytmická dělení; nejde o pevné tempo ani tvrdý limit. První odhad vyžaduje alespoň
2,5 sekundy spektrální historie a čtyři kandidáty nástupů. Vynechané beaty a údery navíc zachovávají historii intervalů.
Nezávislá větev v `web/music-continuous-tempo.mjs` pravidelně hledá také plynulé kolísání absolutní energie
basů, středů a RMS, i bez detekovaných nástupů. Porovnává historii nejvýše osmi sekund s posledními třemi sekundami;
první návrh potřebuje nejméně čtyři sekundy a opakované potvrzení. Stálý tón, pouhé zesilování a náhodný šum
nejsou v syntetických regresích dostatečným důkazem rytmu. Při stejně podpořených násobcích preferuje nejkratší opakování;
to neřeší obecnou hudební nejednoznačnost polovičního/dvojnásobného tempa.
Tato větev vrací BPM a důvěru, ale fázi ponechává `null` (`phaseConfidence: 0`): maximum energie neurčuje spolehlivě beat.
Tanec pak drží rychlost bez vynuceného zarovnávání; nahrané klipy dál potřebují známou fázi pro spuštění.
WASAPI drží v paměti nejvýše 96 odvozených spektrálních snímků a předává všechny nepřečtené snímky v pořadí pomocí pořadového ukazatele,
takže streamování HTTP nezahazuje mezilehlé nástupy. Přetečení fronty se počítá v `droppedFrames`; PCM se do fronty neukládá.
Návaznost zvýhodňuje současnou mřížku a jiné tempo potřebuje před nahrazením opakované potvrzení.
Krátká nejistota ponechá předběžné BPM s klesající důvěrou; větev nástupů vyprší po dvou sekundách bez podpory.
Chybějící nástupy nemažou průběžnou analýzu energie. Ta bez nového potvrzení vyprší do jedné sekundy,
po odeznění kolísání navíc potřebuje nejvýše 1,25 sekundy k odmítnutí dřívějšího rytmu; přerušení vstupu resetuje analýzu.
**Diagnostika hudby** hlásí, zda tempo sleduje rytmus, ověřuje jej po nepravidelném/vynechaném beatu, nebo jej teprve hledá.
Výpadky vzorkování do 0,75 sekundy zachovávají historii; snímek po dlouhém výpadku nesmí vytvořit falešný nástup.
Stále jde o heuristiku, nikoli rozpoznávání hudby oproti řeči; husté synkopy, nejednoznačnost polovičního/dvojnásobného tempa
a další nahrávky ještě vyžadují vyhodnocení. Regresní vzorek ze skladby Alok – *Love Again* kolem 0:55 nyní dává přibližně
128 BPM místo reprodukovaných 192 BPM. Testovací data obsahují jen odvozené obálky nástupů a časové značky, bez audia.
Syntetické testy pokrývají také soupeřící vrstvy 120/192 BPM a skutečné pulzy v rozsahu 60–200 BPM.
Zvukový graf je ztlumený proti zpětné vazbě a nepoužívá STT, cloudové požadavky ani trvalé ukládání audia.

Uživatel kladně posoudil tanec na místě, zvedání pat, dvojité akcenty ramen, sekvence a přizpůsobování energii.
Další vizuální doladění na jiných postavách a posouzení krátkých tanečních odpovědí a výdrží zůstává otevřené; automatické testy toto posouzení nenahrazují. Pohledy, asymetrie paží, protipohyb hrudníku, mimika a trvalejší profily horní poloviny těla jsou uživatelsky ověřené.
Další úkoly popisuje [Rozšíření tance podle živé hudby](../FUTURE_WORK.cs.md#-rozšíření-tance-podle-živé-hudby).
Pohybový adaptér přijímá odvozené parametry odděleně od zachytávání zvuku; na tomto rozhraní může stavět další choreografie.
Ověření: `python -m unittest tests.test_music_capture tests.test_backend`, `node tests/test_music_native.mjs`,
`node tests/test_music_analysis.mjs`, `node tests/test_music_input.mjs`, `node tests/test_music_ui.mjs`,
`node tests/test_avatar_music.mjs` (včetně kontaktu/orientace chodidel, směru kolen, mezí paží a změněných proporcí nohou ve třech měřítkách), `npm run test:js`.
`node tests/test_music_motion_quality.mjs` ověřuje zeslabení podle důvěry, plynulé spodní polohy podřepu při 30/60/120 FPS a čtvrtou intenzitu.
`node tests/test_music_tempo_memory.mjs` ověřuje podržení/zeslabování tempa, pomalejší pohyb po podržení, reset po zastavení vstupu a zrcadlení základních pohybů těla/paží/podřepů.
`node tests/test_music_tempo_slowdown.mjs` ověřuje rychlost během podržení, zpomalování podle nastaveného zeslabování ke 40 BPM, souběžné zmenšování pohybu, vypršení paměti bez opětovného zrychlení, plynulý návrat rytmu a zastavení při tichu při 30/60/120 FPS v obou rytmických režimech.
`node tests/test_music_tempo.mjs` ověřuje souvislé BPM přes chybějící/přidané nástupy, časové odchylky, krátké výpadky vzorkování a skutečné změny tempa.
`node tests/test_music_dance_rhythm.mjs` ověřuje dvojnásobnou frekvenci pohybu, nezměněné zdrojové BPM, plynulé přepínání stylu a souměrnost při 30/60/120 FPS.
`node tests/test_music_choreography.mjs` ověřuje střídání motivů, opěrnou nohu, vyváženost a plynulost kroků při 30/60/120 FPS.
`node tests/test_music_dance_details.mjs` ověřuje občasné dvojité akcenty na kostře, potlačení při slabé hudbě, pevný kontakt špiček při střídání pat, VRM 0/1 a náhradní chování bez kostí špiček při 30/60/120 FPS.
`node tests/test_music_dance_phrases.mjs` ověřuje přechody klidná/energická pasáž při různých hlasitostech, zachování tempa, menší podřepy, sekvence kroků a pohybu na místě a explicitně prázdné vzory při 30/60/120 FPS.
`node tests/test_music_dance_phrasing.mjs` ověřuje odpovědi protější stranou s obměnou síly, jednodobé výdrže horní části těla, pokračující práci nohou a nezávislý pohled, plynulé uvolnění, přednostní přerušení a vypnutí daty při 30/60/120 FPS v obou rytmických režimech.
`node tests/test_music_continuous_tempo.mjs` ověřuje 60–200 BPM bez detekovaných nástupů, oddělení fáze, změnu tempa a odmítnutí stálého tónu, šumu a zesilování.

## Bluetooth headsety: kvalita hudby při aktivním mikrofonu

Klasické Bluetooth headsety používají A2DP pro kvalitní stereofonní hudbu a HFP/HSP pro současný vstup mikrofonu a přehrávání. Otevření mikrofonu sluchátek může přepnout přehrávání do méně kvalitního, obvykle monofonního hovorového režimu, což ovlivní hudbu i hlas Miky. Průběžné naslouchání drží mikrofon otevřený i při čekání na oslovení. Jde o omezení Bluetooth profilů, nikoli nastavení rozpoznávání řeči nebo analýzy hudby v Mice. Příklady sluchátek bez podpory LE Audio jsou Sony WH-CH700N a WH-CH720N.

- **Dočasné řešení:** při poslechu hudby nebo sledování tančící Miky vypni naslouchání horním tlačítkem a podle potřeby ho zase zapni. Tím se uvolní mikrofon naslouchání; systém obvykle automaticky obnoví hudební režim, případně s krátkou prodlevou. Při vypnutém naslouchání nejsou dostupné hlasové povely. Mikrofon sluchátek musí uvolnit také případné testovací nahrávání, analýza hudby přes mikrofon, jiná karta prohlížeče nebo aplikace. Pouhé ztlumení vstupu ani ukončení hlasového rozhovoru jej nemusí uvolnit. Pro analýzu hudby použij sdílený zvuk nebo Windows WASAPI, aby tanec pokračoval bez mikrofonu sluchátek.
- **Zachování hlasových povelů:** sluchátka ponech jako výstup Windows pro hudbu i hlas Miky, ale v **Nastavení → Mikrofon** výslovně vyber mikrofon webkamery, notebooku nebo USB mikrofon. Po změně vstupu zastav a znovu spusť naslouchání; uvolni také případný připojený testovací mikrofon. Pro použití mikrofonu webkamery nemusí být zapnutý její obraz. Mikrofon sluchátek nesmí držet otevřený jiná aplikace.
- **Sluchátka s LE Audio:** Bluetooth přenos a kodeky řeší Windows, ovladače a sluchátka; Mika nepotřebuje zvláštní úpravy kódu, pouze výběr požadovaného mikrofonu. Stereo při aktivním mikrofonu vyžaduje kompatibilní hardware s LE Audio na obou stranách, odpovídající ovladače a aktualizované Windows 11 24H2 nebo novější. Samotné Bluetooth 5.x podporu nezaručuje a ani LE Audio nezaručuje úplně stejnou kvalitu jako při vypnutém mikrofonu. Viz [ověření podpory LE Audio](https://support.microsoft.com/en-gb/windows/hardware/bluetooth/check-if-a-windows-11-device-supports-bluetooth-low-energy-audio) a [nastavení kvality a požadavky](https://support.microsoft.com/en-gb/windows/hardware/bluetooth/configuring-bluetooth-le-audio-quality-settings-on-windows-11) od Microsoftu.
