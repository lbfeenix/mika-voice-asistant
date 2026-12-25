# Rozpoznávání řeči a naslouchání

[Přehled dokumentace](../README.cs.md)

## Automatické propojení a trvalé naslouchání

Po aktualizaci restartuj server a obnov stránku Ctrl+F5. Nic dalšího se neinstaluje.
Automatizace se zapíná samostatně:

- Blok 02: **Ruční nahrávku po ukončení automaticky přepsat** — pro ručně zahájené nahrávání.
- Blok 04: **Automaticky odesílat nové otázky z přepisu** — předává nové otázky vybranému modelu bez kliknutí. Při použití ChatGPT se čerpá tarif.
- Blok 05: **Automaticky číst nové odpovědi odeslané z této karty** — připraví a přehraje hlas.
- Blok 01: **Trvalé naslouchání s oslovenými otázkami a otevřeným rozhovorem** — mikrofon zůstane otevřený a lokálně se zpracovávají úseky řeči.

První zkouška: zapni naslouchání a nech automatické odesílání zatím vypnuté. Řekni
**„Ahoj Miko, kolik je hodin?“**, počkej na pauzu a ověř, že v otázce zůstalo jen „kolik je hodin?“.
Potom zkus navazující otázku bez oslovení; má se předat do pole. Řekni **„Konec Miko“** a ověř, že se neoslovená řeč ignoruje, ale **„Miko, a co zítra?“** se dál přijme.
Pro plně automatický řetězec zapni také automatické odesílání a automatické čtení.
Přihlášení ChatGPT a výběr modelu jsou stále nutné.

### Komu je řeč určená

Při zapnutém naslouchání se oslovená otázka, například **„Miko, jaké bude počasí?“**,
přijme kdykoliv i bez předchozího pozdravu. Oslovení se před odesláním odstraní.
Jednorázová oslovená otázka ponechá Miku čekat na další oslovení.

**„Ahoj Miko“** nebo **„Miko ahoj“** otevře rozhovor bez oslovení.
Každý další přijatý hlasový úsek se považuje za určený Mice, včetně navazujících otázek
jako **„A co zítra?“**. Pozdrav lze spojit s první otázkou, například
**„Ahoj Miko, kolik je hodin?“**. V tomto režimu fungují bez oslovení i přesné místní povely hudby
a animací; přibližná shoda povelu dál vyžaduje výslovné oslovení nebo pozdrav.
Během otevřeného rozhovoru se proto může přijmout i řeč dalších lidí nebo televize.

**„Konec Miko“**, **„Miko konec“** nebo nastavený interval nečinnosti ukončí pouze režim bez oslovení.
Mikrofon zůstane zapnutý a oslovené otázky i povely dál ihned fungují.
Neoslovená řeč se poté ignoruje; pouhá zmínka jména uprostřed věty nestačí.
Nastavení **Ukončit rozhovor bez oslovení po nečinnosti** zachovává dříve uloženou délku.
Každá přijatá otázka obnoví limit, který se pozastavuje během nahrávání, přepisu, zpracování odpovědi
a přehrávání včetně krátkého doznění hlasu. Příprava ani čtení odpovědi tedy neukrajují
z času na další otázku. Oslovená otázka mimo rozhovor jej sama neotevře.

Porovnání oslovení ignoruje diakritiku, velikost písmen a interpunkci.
Ukončení hlasového rozhovoru nemaže historii, nezakládá nový chat ani nevypíná mikrofon;
stávající kontext dál umožňuje navazující otázky. Ruční vypnutí naslouchání mikrofon
uvolní úplně. Pravidla platí pro hlasové úseky vymezené pauzou, ne pro každou gramatickou větu
uvnitř jednoho úseku.
Volba **Nikdy** vypne automatické ukončování režimu bez oslovení: otevřený rozhovor zůstane aktivní až do výslovného ukončení. Tiché naslouchání v tomto režimu neblokuje spontánní průpovídky ani animace při nečinnosti; skutečná hlasová aktivita a zpracování odpovědi je nadále pozastavují. Jinak lze zvolit 10, 20, 30, 45, 60, 90 nebo 120 sekund či 5, 10, 15 nebo 30 minut.
Anglický režim používá vlastní oslovení a fráze, například **„Hello Mika“**, **„Mika bow“** a **„Goodbye Mika“**.

### Místní povely z textového chatu

Do pole otázky lze napsat **Ahoj Miko** / **Miko ahoj**, **Konec Miko** / **Miko konec** nebo oslovený známý povel,
například **Miko ukloň se**, a potvrdit běžným odesláním. Tyto přesné povely se
zpracují místně před přípravou požadavku do LLM, bez předávání modelu a bez
vytvoření chatového tahu. Fungují i bez přihlášeného ChatGPT a lze je zadat během
probíhající odpovědi. Případné vybrané přílohy zůstávají připravené.

Textový start a konec ovládají stejný hlasový rozhovor, pokud je zapnuté trvalé
naslouchání. Textový start sám nezapíná mikrofon. Textový konec zastaví hlas a
vyčistí čekající hlasové otázky stejně jako hlasová ukončovací fráze.
Běžné textové otázky nevyžadují oslovení ani start hlasového rozhovoru a dál se
odesílají do LLM. Pouhá zmínka povelu uvnitř delší otázky se jako povel nezpracuje.
U psaného textu se nepoužívá přibližné porovnávání pro chyby STT.

### Jak se řeč zachytává

Stav rozhovoru se zobrazuje přímo v hlavičce vedle názvu asistenta, například
**Mika / Naslouchání je zapnuté**, **Přemýšlím…** nebo **Načítám rozpoznávání řeči…**.
Po najetí myší nebo zaměření odkazu klávesnicí se zobrazí tooltip s podrobnostmi včetně
souběžného načítání modelů a vysvětlení chyb. Samostatná prostřední bublina, překryv při
přípravě hlasových modelů ani dlouhý stavový blok nad chatem se nezobrazují.

Tlačítko mikrofonu v hlavičce zapíná a vypíná naslouchání a současně ukazuje jeho stav.
Zůstává dostupné i při skrytém chatu. Zapnuté naslouchání se odlišuje od skutečného
zachytávání řeči i dočasného pozastavení během odpovědi.
Při návratu ke stránce Mika obnoví případně pozastavený zvukový kontext mikrofonu.
Pokud se zastaví přísun vzorků zvuku, pokusí se obnovit zpracování se stejným mikrofonem
a zachovaným hlasovým rozhovorem. Pokud se zvuk neobnoví, zobrazí chybu naslouchání.

| Stav mikrofonu | Vzhled tlačítka | Význam |
| --- | --- | --- |
| Aktivní rozhovor | Zelená výplň mikrofonu | Přijímá řeč bez oslovení. |
| Blíží se limit | Oranžová pulzující výplň a odpočet | Od 45 sekund ukazuje zbývající čas do společného limitu nahrávky 55 sekund. |
| Dosažen limit nahrávky | Červená výplň a vykřičník na 5 sekund | Nahrávka dosáhla 55 sekund; otázka se automaticky neodešle. |
| Chyba | Červená výplň a vykřičník na 5 sekund | Nastala chyba mikrofonu nebo přepisu; podrobnosti jsou v tooltipu. |
| Mikrofon není dostupný | Červené zvýraznění a vykřičník | Není vybraný nebo k dispozici žádný mikrofon. Systémový výchozí mikrofon se počítá jako platný výběr, pokud existuje vstupní zařízení. |
| Nahrávání | Modrá pulzující výplň | Zachytává otázku včetně pauz a pokračování řeči. |
| Pohotovost | Zelená výplň mikrofonu | Mikrofon je zapnutý; čeká na oslovenou otázku nebo pozdrav. |
| Pozastaveno | Oranžová výplň mikrofonu | Zachytávání je pozastavené během odpovědi asistenta nebo krátce po doznění hlasu; naslouchání zůstává zapnuté. |
| Přepis | Modrá výplň mikrofonu | Probíhá STT a mikrofon naslouchá případnému pokračování. |
| Připojování | Oranžová výplň mikrofonu | Probíhá připojování mikrofonu. |
| Vypnuto | Šedý přeškrtnutý mikrofon | Hlasové naslouchání je úplně vypnuté. |

Tooltip tlačítka popisuje jeho akci, aktuální stav a během nahrávání také délku nahrávky.
Vykřičník a přeškrtnutí doplňují barevnou indikaci. Pulzování respektuje systémové
nastavení omezeného pohybu. Při přemýšlení nebo přehrávání odpovědi zůstává stav
naslouchání čitelný na mikrofonu, zatímco text vedle názvu popisuje činnost asistenta.

Tlačítko reproduktoru mezi mikrofonem a tlačítkem **Zastavit vše** dočasně ztlumí
veškeré přehrávání v Mice, včetně hlasu, zvukových reakcí, průpovídek a náhledů.

| Stav zvuku | Vzhled tlačítka | Význam |
| --- | --- | --- |
| Příprava TTS | Oranžový reproduktor | Hlasový model se připravuje; tlačítko zůstává dostupné. |
| Zvuk zapnutý | Zelený reproduktor | Zvuk Miky je povolený a nic se právě nepřehrává. |
| Přehrávání | Modrý reproduktor | Mika právě přehrává hlas nebo jiný zvuk. |
| Zvuk vypnutý | Šedý přeškrtnutý reproduktor | Přehrávání Miky je ztlumené; po zapnutí pokračuje se zachovanou hlasitostí. |

Přehrávání během ztlumení běží potichu dál, takže se již uběhlá část neopakuje.
Ztlumení platí do opětovného zapnutí zvuku nebo načtení stránky.

Po nastavené pauze (včetně volby 1 sekundy) začne STT a mikrofon dál ukládá zvuk stejné promluvy
do bufferu. Pokud před potvrzením přepisu pokračuje souvislá řeč, původní výsledek se nepoužije.
Po další pauze se znovu přepíše celé dosud nasbírané audio; postup se může opakovat.
Současně běží nejvýše jeden požadavek STT a uchovává se pouze nejnovější čekající snímek audia.
Před přijetím přepisu, hlasového povelu nebo gesta zvukový procesor ověří, že nezačalo pokračování.
Nepřidává se další pevná čekací doba. Krátká kliknutí se nepovažují za souvislé pokračování řeči.
Po potvrzení výsledku začne pozdější řeč novou promluvu. Celá spojená nahrávka má stále limit
55 sekund; při jeho dosažení se otázka automaticky neodešle. Vypnutí naslouchání vymaže buffer.

Chyba LLM nebo Home Assistantu ukončí daný požadavek, ale neblokuje nové hlasové otázky.
Neúspěšný hlasový příkaz se nevrací do pole otázky a otázky zařazené před chybou se zahodí,
aby se automaticky neopakovaly. Chyba zůstane ve stavovém řádku; rozepsaný text uživatele
a neúspěšné ruční otázky zůstávají chráněné ve vstupním poli.

Trvalé naslouchání před automatickým předáním přepisu kontroluje také jistotu rozpoznání,
odhad zvuku bez řeči a opakování textu. Jednoslovné přepisy mají přísnější práh, aby zakašlání
nebo šum méně často vytvořily samostatnou otázku. Při odmítnutí se nic neposílá do LLM;
čekání na otázku zůstane aktivní do běžného časového limitu. Jde o heuristiku, která může odmítnout
i nezřetelně vyslovené slovo a nezachytí každý falešný přepis. Ruční test přepisu zůstává nefiltrovaný;
výsledek API obsahuje původní text, metriky segmentů a případný důvod odmítnutí pro ladění.

Přísnost je nastavitelná v **Nastavení → Mikrofon → Přísnost kontroly přepisu**.
Volby jsou **Mírná**, **Běžná** (původní prahy), **Přísná** (nově výchozí) a **Velmi přísná**.
Volba se ukládá na server jako `sttStrictness` a další zaznamenaný úsek ji použije i bez vypnutí naslouchání.
Vyšší přísnost odmítá více nejistých výsledků, ale může odmítnout i skutečné krátké či nezřetelné odpovědi.
Nejde o detektor kašle ani o zákaz slova „konec“; spolehlivě rozpoznaná slova se mohou přijmout ve všech režimech.
Ve výsledku API je zvolený režim jako `quality_level`. Ruční srovnávací přepis zůstává bez filtrace.

- Není použit cloudový rozpoznávač ani samostatný neuronový detektor wake wordu.
  Krátké úseky se přepisují lokálním Whisperem i během čekání na oslovení. Mimo otevřený rozhovor se bez oslovení nepředávají modelu.
- **Pauza před zahájením otázky** je ve výchozím nastavení 2 s. Při čekání na oslovení se počítá od konce poslední řeči, i když už Mika předchozí úsek přepsala. Pauzu můžeš vypnout nebo nastavit od 0,5 do 5 s. V otevřeném rozhovoru ani při diktování se tato podmínka nepoužívá.
  Při zapnuté volbě **Používat Silero VAD při automatickém naslouchání** vyhodnocuje Mika každých 32 ms zvuku místně v samostatném vlákně prohlížeče. Pauzu spustí znovu jen zvuk, který detektor označí jako řeč a který dosáhne nastaveného prahu hlasitosti. Během čekání se v záhlaví zobrazuje **Čekám na ticho**. Psaní na klávesnici nebo vrznutí židle se do pauzy počítá, pokud je detektor vyhodnotí jako hluk. Hlas jiné osoby i některá zakašlání mohou čekání obnovit.
  Mika uchovává původní zvuk v paměti až do rozhodnutí detektoru. Při vypnuté detekci používá jen hlasitost. Pokud se model nenačte nebo se zpracování opozdí o 3 s, Mika na to upozorní v nastavení mikrofonu a přejde na detekci podle hlasitosti. Při chybějících knihovnách spusť v kořeni projektu `npm ci` a restartuj Miku.
  Při výchozím nastavení Mika na začátku řeči vyžaduje 160 ms řeči. Se zapnutým detektorem Silero stačí, když hlas překročí práh hlasitosti na začátku. Detektor zachová i následující tišší slabiky, pokud je stále rozpoznává jako řeč. Krátké poklesy mezi slabikami do celkových 80 ms toleruje a zachová zvuk od začátku oslovení.
  **Pauza, která ukončí otázku** zůstává samostatná a určuje, kdy se již zachycený úsek začne přepisovat.
  Zachová se až 0,5 s zvuku před rozpoznaným začátkem. Následný přepis používá [Silero VAD](https://github.com/snakers4/silero-vad) z [faster-whisper](https://github.com/SYSTRAN/faster-whisper).
- Při vynechávání tichého hlasu sniž práh (např. -48 dBFS). Při častém spouštění hlukem jej zvyš.
  Při předčasném dělení během přemýšlení prodluž pauzu.
  Dřívější poznámky uváděly výchozí 1,4 s a delší příklad 2,8 s; aktuální volby jsou 0,5, 1, 1,5, 2, 2,5 a 3 s.
- Úsek má limit 55 s. Při jeho dosažení se automaticky nepředává neúplná otázka; zkus kratší otázku.
- Během čekání na odpověď a přípravy/přehrávání hlasu se v základním režimu nové úseky nezachytávají ani neřadí do fronty.
  Po doznění hlasu se vyčká ještě 650 ms. Toto je výchozí režim; souběh lze zapnout volbou pro headset níže.
- Čas do automatického ukončení konverzačního režimu neběží během řeči ani odpovědi asistenta.
- Ignorovaná řeč mimo otevřený rozhovor se neukládá do porovnání nahrávek; poslední lokální přepis může zůstat dočasně v paměti serveru.
- Ruční nahrávání je během naslouchání vypnuté. Pro testovací porovnání naslouchání vypni.
- Pro hlasový režim používej jednu otevřenou kartu. Stav STT i konverzace je společný pro tento server.
- Automatické odeslání nepřepíše rozepsanou otázku. Přepis pak můžeš převzít a odeslat ručně.
  Opakované přepisy stejné nahrávky se automaticky znovu neposílají; síťová chyba se automaticky neopakuje.

Ověření bez mikrofonu: `node tests/test_microphone_indicator.cjs`, `node tests/test_voice_routing.cjs`, `node tests/test_segmenter.cjs`, `node tests/test_listen_frontend.cjs`.
Testují oslovení, timeouty, konverzační režim, zachování začátku řeči, pauzy, ignorování neoslovených úseků mimo rozhovor,
pozastavení při odpovědi, opakované pokračování během STT, potlačení zastaralých výsledků,
potvrzení ve zvukovém procesoru, limity nahrávky a uvolnění mikrofonu.
Skutečná citlivost headsetu a detekce pauz čekají na poslechový test uživatele.

### Souběžné naslouchání s headsetem

V bloku 01 jsou dvě samostatně ukládané volby, obě ve výchozím stavu vypnuté:

- **S headsetem naslouchat i během odpovědi** ponechá mikrofon aktivní během LLM i TTS.
- **Novou otázkou přerušit odpověď** navíc dovolí zastavit dosavadní odpověď novou otázkou nebo oslovením.
  Uplatní se pouze při zapnutém souběžném naslouchání.

Volby lze přepínat i během naslouchání. Dříve uložené souběžné naslouchání zůstává zachované,
nová volba přerušování se bez výslovného zapnutí neaktivuje.

Rozpoznávání jednotlivého úseku stále krátce blokuje snímání dalších úseků.
Bez přerušování se nové adresované otázky při zapnutém automatickém odesílání řadí do fronty
(nejvýše 10 čekajících otázek). Fronta je vidět pod stavem chatu a lze ji zrušit tlačítkem.
Otázky se odesílají po jedné, hned jak skončí generování předchozí textové odpovědi.
Na její dohrání se nečeká: další LLM odpověď a její hlas se připravují během poslechu té předchozí.
Přehrávač má samostatnou frontu odpovědí a dodržuje pořadí všech vět i celých odpovědí;
nové automatické ani ruční odeslání otázky samo o sobě rozpracovaný hlas nezastaví.
Pozastavení přehrávače pozastaví přehrávání fronty, příprava může pokračovat do limitu zásoby.
Syntéza běží po jednom úseku, přednost má právě přehrávaná odpověď. Zásoba má nejvýše osm WAV úseků
včetně právě přehrávaného a nejvýše dva čekající úseky na odpověď; další text čeká bez syntézy.
Toto funguje jak při průběžném čtení po větách, tak při čtení celé dokončené odpovědi.
Rozepsaná ruční otázka nebo vybrané přílohy automatické čerpání fronty pozastaví.
Při chybě nebo přerušení předchozí odpovědi se fronta automaticky neposouvá.
Bez automatického odesílání zůstává dostupný poslední přepis přes **Použít poslední přepis**.

Fronta je pouze v paměti aktuální stránky. Nový/jiný chat či účet, zastavení naslouchání,
ukončovací fráze, vypnutí automatického odesílání nebo výslovné přerušení čekající otázky zruší.
Ukončovací fráze stále výslovně zastaví hlas a vrátí naslouchání k čekání na oslovení.
Mimo otevřený rozhovor se neoslovená řeč v místnosti nepředává dál. V otevřeném rozhovoru se veškerá přijatá řeč považuje za určenou Mice.

Při zapnutém přerušování nové rozpoznané oslovení nebo otázka zastaví hlas asistenta.
Pokud se ještě generuje původní odpověď, aplikace požádá i o přerušení jejího příjmu.
Stream se uzavře při nejbližší přijaté události; neúplná výměna se nepřidá do historie.
Nová otázka se potom odešle, pokud je zapnuté automatické odesílání. Jinak zůstane v poli.
Při pomalém nebo přerušeném spojení může původní požadavek chvíli dobíhat. Pokud čekání přesáhne 20 s,
nová otázka zůstane v poli pro ruční odeslání; automaticky se neopakuje.
Již dokončená textová odpověď zůstává v historii i při zastavení jejího přehrávání.

Přerušení není okamžitý detektor prvního slova: čeká na pauzu a lokální přepis, který potvrdí přijatou otázku nebo pozdrav.
S reproduktory se může hlas AI dostat zpět do mikrofonu a způsobit nechtěné reakce; pro tuto volbu používej headset.
Vypnutí volby vrátí původní pozastavování mikrofonu během odpovědi.

Ověření: `tests/test_voice_question_queue.cjs` ověřuje pořadí fronty a odeslání ihned po LLM i během TTS,
ochranu konceptu, duplicit a zrušení fronty. Test mikrofonního kontroleru obsahuje samostatné zapnutí přerušování i ignorování neoslovené řeči mimo rozhovor;
`tests/test_speech_queue.cjs` ověřuje přípravu dalšího hlasu během předchozí odpovědi, pořadí přehrávání,
omezení zásoby a zrušení všech čekajících odpovědí.
test rozhovoru přes HTTP ověřuje zahození opožděné původní odpovědi a přijetí nové otázky.
Test SSE ověřuje uzavření přerušeného streamu. Souběh na skutečném headsetu čeká na ověření uživatelem.
