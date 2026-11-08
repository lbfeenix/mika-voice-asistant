# Budoucí práce

[English](FUTURE_WORK.md) | **Čeština**

Poznámka z dohody s uživatelem, 5. listopadu 2026.
Jde o odložené úkoly k budoucímu řešení, nikoli o zadání k okamžité implementaci.
Při zápisu této poznámky se aplikační kód nemění.

## Trvalá historie rozhovorů

Základ implementován po následném souhlasu uživatele: SQLite, správa rozhovorů, export JSON/Markdown,
obnova po restartu, stavy nedokončených odpovědí, denní zálohy a serverový `config.json`.
Přílohy jsou samostatně v `.local/files/`, v SQLite zůstávají metadata. Zálohy zahrnují i soubory
a aplikace umí místně vytvořit TXT/MD/CSV/JSON z odpovědi modelu.
Kontext se zatím omezuje na poslední dokončené výměny. Automatické souhrny a vyhledávání starších pasáží zbývají.

- Ukládat otázky a odpovědi tak, aby přežily restart serveru.
- Umožnit více samostatných rozhovorů a jejich opětovné otevření.
- Vyřešit správu, mazání a případný export historie.
- Rozlišovat dokončené, přerušené a chybové výměny.
- Navrhnout, jak dlouhé rozhovory zkracovat či shrnovat při sestavování kontextu.

## Relevantní dlouhodobá paměť

Základní ručně vyplňovaný profil je implementovaný v serverové konfiguraci: oslovení, tykání/vykání,
jazyk, délka odpovědí, informace o uživateli a vlastní pokyny. Následující automatická paměť a výběr relevantních informací zbývají.

- Uchovávat důležité informace o uživateli, jeho preferencích a projektech i napříč rozhovory.
- Pro aktuální otázku vybírat relevantní vzpomínky a pasáže z historie; neposílat vždy celý archiv.
- Rozlišit původní zprávy, souhrny a odvozené informace, včetně jejich zdroje a stáří.
- Umožnit uživateli paměť zobrazit, opravit, odstranit a řídit, co se má uchovávat.

## Načítání běžných konverzací z ChatGPT

- Prozkoumat import vybraných konverzací nebo uživatelem dodaného exportu historie.
- Umožnit v importovaných konverzacích vyhledávat a přikládat relevantní části do kontextu.
- Vyřešit opakované importy, aktualizace a duplicity; zachovat zdroj konverzací.
- Před implementací znovu ověřit tehdy dostupná oficiální rozhraní a oprávnění.
- Současné přihlášení Sign in with ChatGPT neposkytuje přístup k běžným chatům ani vzpomínkám.
  Import archivu sám o sobě nezajišťuje živou synchronizaci nových chatů.

## Podpora jiných LLM

- Umožnit kromě ChatGPT použít jiné poskytovatele i lokální modely, například přes Ollama.
- Oddělit poskytovatele LLM od STT, TTS, historie a paměti tak, aby šel vyměnit bez přepisování celé aplikace.
- Vyřešit výběr modelu, streamování, přerušování a rozdílné možnosti kontextu jednotlivých poskytovatelů.
- Určit pravidla pro sdílení historie a paměti mezi poskytovateli a srozumitelně zobrazovat, kam se text odesílá.
- Zachovat rozpočtovou preferenci uživatele: bez dalšího předplatného, přednostně zdarma a lokálně;
  případné výdaje nejvýše přibližně 15 USD jednorázově bez nového souhlasu s jiným rozpočtem.

## Rozhodnutí ponechaná na později

- Úložiště historie je SQLite a společná konfigurace JSON. Vyhledávání a případné embeddingy pro paměť zatím nejsou vybrané.
- Není rozhodnuto, co se bude pamatovat automaticky a co jen po výslovném uložení uživatelem.
- Dlouhodobá paměť, import běžných chatů z ChatGPT a další poskytovatelé LLM zůstávají odložené.


## Doplňkové kosti a vlastní výrazy v animacích VRMA

Odloženo po dohodě s uživatelem 6. listopadu 2026; nyní neimplementovat.

- U animace umožnit vypsat skutečně animované kosti a výrazy a porovnat je s vybraným avatarem.
- Rozlišit podporované, chybějící a zatím nepřehrávané stopy; přítomnost kosti v souboru sama neznamená, že je animovaná.
- Prozkoumat například pohyb kočičích uší nebo ocasu: může být řízen vlastními kostmi či vlastními výrazy, nikoli standardní humanoidní kostrou.
- Případně doplnit jednoduché přiřazení vlastních kostí/výrazů ke konkrétnímu modelu; nerozpoznávat doplňky automaticky jako podmínku implementace.
- Chybějící cílové kosti či výrazy bezpečně přeskočit a přehrát zbytek; při nulovém využitelném pohybu dát srozumitelnou informaci.
- Zvážit podporu čistě výrazových VRMA, které současný import odmítá bez rotací humanoidních kostí.
- Zachovat přednost artikulace, mrkání a vlastní mimiky aplikace při případném přehrávání výrazů ze souboru.


## Nastavitelné délky přechodů animací a póz

Námět z 6. listopadu 2026; po dohodě s uživatelem odloženo, nyní neimplementovat.

- Zvážit samostatnou délku náběhu a návratu pro každou animaci; u statických póz také délku výdrže.
- Rozlišit prolínání uvnitř časové osy klipu od samostatného přechodu do počáteční pózy před přehráním celého klipu a návratu po jeho konci.
- Zachovat současné individuální přechody vestavěných gest a automatické vyhlazování přerušení, dokud se nenavrhne společné ovládání.
- Delší prolínání uvnitř klipu může potlačit začátek či konec pohybu; ošetřit krátké klipy a srozumitelně vysvětlit dopad nastavení na celkovou délku.
- Samotná interpolace neřeší kolize končetin ani kontakt chodidel s podlahou; složitější přechody a mezistavy lze připravit v Blenderu.


## Audio odpovědí: záměrně bez trvalého ukládání

Rozhodnutí uživatele z 6. listopadu 2026; jde o žádoucí chování, nikoli chybějící funkci.

- Vygenerované audio odpovědí neukládat trvale do souborů, SQLite ani záloh historie.
- Při opakovaném přehrání odpovědi znovu vygenerovat TTS z uloženého textu podle aktuálně zvoleného hlasu a jeho nastavení.
- Uživatel bude hlas dále měnit a ladit; přehrávání starého uloženého audia by obcházelo aktuální volby.
- Dočasné držení audia v paměti pro právě přehrávanou odpověď a frontu vět je v pořádku; nezavádět automatickou trvalou audiohistorii.

## Samostatný jazyk hlasového výstupu: zážitek jako film s titulky

Námět z 6. listopadu 2026; po dohodě s uživatelem odloženo, nyní neimplementovat.

- Umožnit mluvit česky a dostávat české textové odpovědi LLM, ale poslouchat jejich anglický překlad; cílem je pocit jako při sledování filmu v cizím jazyce s českými titulky.
- Přidat samostatný jazyk hlasového výstupu, výchozí podle jazyka komunikace, a vybírat hlasy i knihovnu hlasů podle něj; zachovat nezávislé nastavení STT.
- Před TTS přeložit odpověď do zvoleného jazyka hlasového výstupu. Samotný výběr cizojazyčného hlasu text nepřeloží; český originál ponechat v chatu a historii.
- Vyřešit překlad při postupném předčítání, pořadí úseků, přerušení a opakované přehrání; posoudit prodlevu a zachování významu při překladu po větách.
- Případné časování či zvýrazňování českého textu podle cizojazyčného audia navrhnout později; překlad může změnit délku a členění vět.
- Zachovat rozhodnutí neukládat audio trvale; při opakovaném přehrání respektovat aktuální jazyk a hlas.

## Tanec avatara podle živé hudby

Potvrzený plán z dohody s uživatelem 7. listopadu 2026; na následnou žádost uživatele byla zahájena příprava.

- Připraveno: místní analýza nezávislá na vykreslování (`web/music-analysis.mjs`) a výslovně spouštěný vstup z mikrofonu či sdíleného zvuku (`web/music-input.mjs`), včetně automatických testů parametrů a životního cyklu vstupu. K dispozici jsou energie, frekvenční pásma, kandidáti rytmických nástupů a předběžné tempo/důvěra podle vážené rytmické mřížky; zatím nejde o spolehlivé sledování rytmu. Laboratoř obsahuje panel výběru zdroje a spuštění/zastavení (`web/music-ui.mjs`) s živými údaji a testy ovládání i uvolnění zdrojů.
- Implementováno: výslovně zapínaný adaptér pohybu podle hudby (`web/avatar-music.mjs`) se čtyřmi intenzitami, reakcemi na energii/pásma/nástupy, postupným srovnáváním s předběžným tempem, utlumením při tichu/zastaralém vstupu a zastavením u avatara. Uživatel potvrdil, že první pohyb dobře sleduje beaty. Pohyb horní části těla je nyní 1,5krát silnější, s pohupováním/otáčením kyčlí, ohýbáním kolen do rytmu a mírným rozkročením. Dvoukostní IK nohou (`web/avatar-music-legs.mjs`) zachovává výšku/orientaci chodidel a délky segmentů po prolínání póz. Hlasové/ruční/VRMA/testovací akce si zachovávají přednost; náhodné klidové animace ustoupí hudebnímu režimu. Testy pokrývají přechody, směr kolen, kontakt chodidel, meze paží, škálované/proporčně upravené/otočené kostry i záložní chování při neúplných nohách. Vizuální vyhodnocení rozšířeného pohybu na uživatelově avatarovi ještě zbývá.
- Aktualizace 8. listopadu 2026: uživatel požádal o měkčí obrat v dolní poloze podřepu a výrazně menší pohyb při poklesu důvěry v tempo. Podřep nyní probíhá přes dva beaty se širší spodní polohou a tlumenou svislou odezvou; akcenty nástupů už prudce nestlačují pánev dolů. Vyhlazená důvěra škáluje parametry těla/kyčlí/kolen/postoje od drobného zbytkového pohybu po plný rozsah, s pomalejším obnovením než zeslabením. Přidána intenzita Velmi výrazná (2x). Automatické testy pokrývají pokles/obnovení důvěry, plynulost při 30/60/120 FPS a kontakt chodidel při nejvyšší intenzitě. Vizuální ověření tohoto doladění ještě zbývá.
- Doladěna návaznost tempa a souměrnost: spolehlivý odhad se při poklesu důvěry podrží deset sekund, potom pomalu slábne a po třiceti sekundách vyprší. Trvalejší výrazný pokles RMS obejde podržení; tichá pasáž/pauza 1,5 sekundy nebo zastaralý/zastavený vstup paměť vymaže. Avatar hlásí použití zapamatovaného tempa odděleně od surové analýzy. Společné parametry páru, sladěný výkyv/natočení, shodné dvoubeatové podřepy v obou polovinách čtyřbeatového páru a utlumení klidového pohupování odstraňují systematickou levopravou nerovnováhu. Automatické testy pokrývají částečný/úplný pokles důvěry, reset při ztišení/pauze, zachování rychlosti a zrcadlení těla/paží/podřepů. Vizuální ověření na uživatelově avatarovi ještě zbývá.
- Rychlejší náběh a stabilnější BPM: čerstvá důvěra alespoň 70 % zrychluje rozběh pohybu; testy vyžadují většinu rozsahu do 0,75 sekundy. Křehké rozhodování podle odchylek intervalů nahradily vážené důkazy rytmické mřížky, tolerance vynechaných/přidaných nástupů, potvrzování změny tempa a krátký stav ověřování. Krátké výpadky vzorkování už nezahazují celou historii. Laboratoř rozlišuje sledování, ověřování a hledání. Syntetické testy při 90/120/180 BPM pokrývají vynechané/přidané údery, časové odchylky a skutečnou změnu tempa; ověření na uživatelově hudbě ještě zbývá.
- Styl tance a doladění odezvy: pohyb na každý beat je nově výchozí; volitelný styl na každý druhý beat sníží frekvenci pohybu na polovinu bez změny odhadovaného BPM nebo restartu zvuku. Samostatně integrovaná fáze pohybu zachovává pózu při přepnutí. Oba styly zachovávají zrcadlení a tlumení přizpůsobené rychlosti. Čerstvá důvěra alespoň 60 % dosáhne v syntetických testech většiny rozsahu do 0,3 sekundy. Plná síla se při ztrátě tempa nově drží deset sekund, potom následuje zeslabování s časovou konstantou šest sekund a vypršení po třiceti sekundách; výjimky pro ztišení/pauzu/zastaralý vstup se nemění. Testy pokrývají přepínání stylu, dvojnásobnou frekvenci, oba styly na kostře při nejvyšší intenzitě a prodloužené podržení.
- Další etapa implementace: vyhodnotit skutečný vizuální pohyb a skutečnou hudbu na dalších postavách, rozšířit taneční prvky a přidat kroky/přechody se zvedáním chodidel. Časový posun, spolehlivější sledování rytmu a širší ověření proporcí postav zůstávají neimplementované.
- Uživatelské ověření: analýza přes mikrofon funguje. Sdílení obrazovky ve Firefoxu zatím nevrací použitelnou zvukovou stopu; panel vysvětluje toto omezení a doporučuje Chrome/Edge se zapnutým sdílením zvuku. Uživatel potvrdil funkční zachytávání v Chromu při výběru aplikace nebo celé obrazovky, nikoli vybraného okna YouTube. Dočasná změna viditelnosti během výběru zdroje už neruší čekající požadavek ani neschová jeho chybu chybějícího zvuku.
- Implementováno: třetí zdroj, Windows WASAPI loopback, s výběrem výstupu, místním zachytáváním nezávislým na prohlížeči, předáváním pouze odvozených spektrálních dat, vlastnictvím relace a pětisekundovou platností při ztrátě spojení. Závislost Windows je omezená na tuto platformu. Uživatel potvrdil funkční zachytávání přes WASAPI. Automatické testy pokrývají zachytávání, spektra, API, životní cyklus i rozhraní. Registr poskytovatelů podporuje budoucí čtvrtý zdroj přes monitory Linux PulseAudio/PipeWire; zachytávání pro Linux zůstává neimplementované.

- Automatické ukládání editoru animací: systémová i nahraná nastavení se ukládají po 400 ms pauze při psaní nebo hned při změně, bez ručního tlačítka Uložit. Opětovné použití prvků editoru zachovává rozbalení, rozepsané hodnoty, fokus a kurzor při zápisech i přehrávání. Postupná slučovaná fronta brání ztrátě novějších změn při pomalých odpovědích a zápisech systémových pravidel; jazykové varianty povelů přežívají přepnutí. Neplatné vstupy zůstávají místní, chyba ponechá rozepsaný formulář a nabídne Zkusit uložit znovu. Nahrávání/mazání/obnovení výchozích pravidel koordinuje čekající zápisy. Testy pokrývají pomalé odpovědi, souběžné změny, validaci/opakování, jazyky, opuštění stránky a mazání.
- Společné časování hudební odezvy: Analýza hudby nově nabízí na server ukládané podržení tempa (výchozí 10 s, 0–60), časovou konstantu následného zeslabování (6 s, 0,1–30), náběh pohybu (0,3 s, 0,1–5) a zastavení (0,5 s, 0,1–5). Oba pohledy používají platné změny za běhu bez vymazání nalezeného tempa či restartu zachytávání. Vypršení paměti se škáluje podle podržení/zeslabování; tiché pauzy a zastaralý vstup mají stále přednost. Obálky náběhu/zastavení běžného tance a zastavení klipů spuštěných hudbou používají nastavené časování, přednostní akce ale mohou zasáhnout okamžitě. Testy pokrývají skutečný pohyb, dlouhé/nulové podržení, přednost ticha, uložení desetinných hodnot, validaci a rušení klipů. Nastavitelný posun synchronizace zůstává další prací.
- Společná tolerance tanečního BPM: Analýza hudby nově nabízí jedinou celočíselnou toleranci 0–50 % (výchozí 10 %), ukládanou na server pro všechny nahrané taneční klipy v obou pohledech. Shoda se počítá vůči BPM každé animace; nula vyžaduje přesnou shodu. Změny za běhu ověřují i načítané/přehrávané hudební klipy. Editor animací odkazuje na toto společné nastavení. Testy pokrývají hranice, neplatné/prázdné hodnoty, ukládání a vyřazení klipu za běhu.
- Nahrané taneční klipy: nastavení nesystémových animací nově obsahuje jeden checkbox Taneční animace a pole BPM 30–300, s ukládáním, validací a zálohami. Uživatel zvolil pro četnost stávající rozmezí intervalu nečinnosti; platí vlastní odstup opakování a počet opakování, bez pole pravděpodobnosti a druhého povolovacího checkboxu. Samostatný hudební plánovač vybírá klipy podle společné tolerance BPM (výchozí ±10 %), sdílí historii odstupů, omezuje bezprostřední opakování, začíná na následujícím beatu a upravuje rychlost přehrávání včetně pomalého rytmu. Mezery vyplňuje běžný tanec; při ztišení/zastaralém vstupu, změně tempa/stylu nebo přednostní akci ustupují jen klipy spuštěné hudbou. Ruční přehrávání se nemění. Funkci pokrývají testy plánovače, přehrávání, editoru, backendu a skutečné animační smyčky rozhovoru. Hledání začátku beatu v klipu a automatické zjišťování BPM zůstávají neimplementované.
- Hudební ovládání rozhovoru: hlavní Nastavení nově obsahuje společné hudební volby bez diagnostických údajů. Hlavička přepíná Analýza hudby / Ukončit hudbu, umožňuje zrušení během výběru zdroje, zobrazuje chyby spuštění mimo Nastavení a reaguje na ukončení zachytávání či skrytí stránky. Zastavit vše také uvolní hudbu. Laboratorní diagnostika a pravidla místního zachytávání zůstávají zachované; označení experiment bylo odstraněno. Testy pokrývají oba pohledy, společné uložené volby, lokalizaci, nedostupné zdroje a uvolnění prostředků.
- Trvalé hudební volby: zdroj a nativní výstup se ukládají v daném prohlížeči; povolení pohybu, intenzita a rytmus do nastavení serveru. Nově je výchozí rytmus na každý beat, výslovně uložená pomalejší volba zůstává zachována. Nativní výstupy se obnovují po asynchronním načtení; při chybějícím zařízení se použije výchozí systémový výstup bez vymazání uloženého ID. Obnovení voleb nikdy nezapne zachytávání a Zastavit tanec uloží vypnutí pohybu. Testy pokrývají obnovení stránky, dynamické poskytovatele, chybějící zařízení, zablokované/poškozené úložiště a serverovou validaci.
- Oprava tempa na skutečné nahrávce: v uživatelově ukázce Alok – Love Again kolem 0:55 byl reprodukován odhad přibližně 192 BPM. Nezávislé detektory nástupů v pásmech a autokorelace průběžných vícepásmových obálek nyní v tomto úseku dávají přibližně 128 BPM. Široká měkká preference tempa pomáhá rozlišit soupeřící rytmická dělení bez pevného BPM. WASAPI nově předává všechny nepřečtené spektrální snímky z omezené fronty 96 snímků místo pouhého posledního stavu. Testy pokrývají odvozené obálky skutečné nahrávky (bez audia), soupeřící vrstvy 120/192 BPM, skutečné pulzy 60–200 BPM, pořadí dávek a přetečení fronty. Další hudbu je potřeba vyhodnotit; první spektrální odhad potřebuje alespoň 2,5 sekundy historie.
- Nechat Miku tančit podle skutečně přehrávané hudby: průběžně odhadovat rytmus, tempo, energii a frekvenční pásma a podle nich řídit načasování, intenzitu a kombinace pohybů místo pouhého přehrávání stále stejné smyčky.
- Podporovat mikrofon pro hudbu v místnosti a interní zachytávání zvuku počítače nebo vybrané aplikace/karty pro poslech do sluchátek; nabídnout výběr zdroje.
- Navázat na současný webový projekt, Web Audio a Three.js/VRM animace; samostatná Windows aplikace není podmínkou. Ověřit sdílení zvuku v podporovaných prohlížečích včetně uživatelského potvrzení a omezení dostupných zdrojů; pro přímé zachytávání ve Windows je nyní dostupný WASAPI loopback v místním backendu.
- Kombinovat více tanečních prvků s plynulými přechody a reakcemi na tiché pasáže, výrazné nástupy i zastavení hudby; samotná hlasitost nemá být jediným řídicím signálem.
- Řešit synchronizaci pohybů se slyšenou hudbou, včetně nastavitelného časového posunu pro Bluetooth sluchátka.
- Analyzovat hudbu místně bez nutnosti STT, LLM, odesílání audia do cloudu nebo jeho trvalého ukládání; podle potřeby předávat animaci pouze odvozené hudební parametry.
- Vyřešit souběh s hlasovým rozhovorem, artikulací a existujícími ručními i automatickými animacemi; umožnit taneční režim snadno zapnout a zastavit.

## Směr avatarů: zachovat VRM, MMD pouze jako budoucí možnost

Rozhodnutí z dohody s uživatelem 7. listopadu 2026; nejde o zadání podpory MMD ani přepisu aplikace.

- Zachovat VRM/VRMA jako základ Miky. Pro osobního asistenta, mimiku, gesta a plánovaný tanec podle živé hudby jde o vhodný směr; samotný tanec není důvodem přecházet na MMD.
- Rozlišovat možnosti VRM od současných omezení přehrávače. VRM kostru lze řídit i procedurálně, vrstvit pohyby a doplnit IK; VRMA klipy nejsou jediným možným zdrojem pohybu.
- Při rozvoji tance oddělit analýzu hudby od avatara a obecné chování od konkrétního přehrávače. Navrhnout priority pohybových vrstev a brzy ověřit přechody, kontakt chodidel s podlahou a různé proporce postav, aby se problémy odhalily před rozsáhlou implementací.
- Případná budoucí podpora MMD modelů i animací vedle VRM je technicky možná, ale vyžadovala by samostatnou integraci a ověření vhodného runtime. MMD a VRM nejsou přímo zaměnitelné; přenos pohybu vyžaduje přizpůsobení kostry, IK a proporcí, mimika vlastní mapování a fyzika se automaticky nepřenáší.
- Existující babylon-mmd dokládá možnost přenosu animací mezi MMD a humanoidními postavami, ale není přímo zapojený do současného Three.js přehrávače. Nejde o záruku kompatibility každého modelu nebo animace.
- MMD samo neřeší generování tance podle libovolné živé hudby. Případné doplnění či změna systému by byly náročnější, nikoli principiálně nemožné; nyní nejsou plánované a nejsou podmínkou rozvoje Miky.

## Samostatné zahájení rozhovoru podle kontextu

Potvrzený plán z dohody s uživatelem 7. listopadu 2026; implementovat v budoucnu, nikoli v rámci tohoto zápisu.

- Umožnit Mice občas samostatně zahájit běžný rozhovor, nejen připomínat úkoly: navázat na dřívější téma, zeptat se na výsledek, nabídnout zajímavost nebo hravou otázku podle zájmů uživatele.
- Využívat relevantní historii, dostupnou paměť a skutečně známé události; nepředstírat znalost okolí, činnosti uživatele nebo obsahu hudby bez příslušného zdroje.
- Oddělit rozhodování aplikace o vhodné chvíli od návrhu promluvy modelem; model smí zvolit i mlčení. Nevolat LLM nepřetržitě a nespouštět promluvu povinně při každém uplynutí intervalu.
- Zohlednit nedávno použitá témata, aby se neopakovala. Při nezájmu či chybějící odpovědi uživatele nepokračovat v pobízení a nevyžadovat pozornost.
- Nabídnout nastavitelnou míru iniciativy, četnost, klidové hodiny a snadné dočasné i trvalé vypnutí, včetně hlasového povelu typu „Miko, teď mě neruš“.
- Koordinovat iniciativu s nasloucháním, hlasovým i textovým rozhovorem, TTS a animacemi; nemluvit přes uživatele ani probíhající odpověď. Návrh musí fungovat v Mice bez závislosti na plánovaných úlohách přímo v ChatGPT.

## Krátké spontánní průpovídky a hlasové projevy

Potvrzený plán z dohody s uživatelem 7. listopadu 2026; implementovat v budoucnu, nikoli v rámci tohoto zápisu.

- Vedle kontextových rozhovorů umožnit krátké samostatné projevy bez návaznosti na úkol nebo předchozí konverzaci, například „Dnes mám ale dobrou náladu“, „Tak co bych tak provedla?“ nebo „Tádidídadá“; cílem je živější osobnost avatara.
- Začít knihovnou lokalizovaných hlášek a drobných hlasových projevů bez nutnosti volat LLM při každém spuštění; případně doplnit občasné generování nových variant.
- Propojit projevy s úsměvem, gestem, pohupováním nebo tanečními prvky. Pro skutečně hudební pobrukování zvážit samostatné krátké zvukové prvky, protože běžné TTS nemusí zpívanou podobu podat vhodně.
- Rozlišit stylizovanou náladu postavy od faktických tvrzení: například „Venku je hezky“ použít jen s odpovídajícími údaji o počasí, jinak zvolit nefaktickou formulaci.
- Umožnit tuto funkci nastavit a vypnout nezávisle na kontextovém zahajování rozhovorů; řídit četnost, náhodné rozestupy, klidové hodiny a dlouhý odstup opakování stejné hlášky.
- Průpovídka nevyžaduje odpověď a sama nezahajuje aktivní hlasový rozhovor; zabránit tomu, aby vlastní zvuk Miky spouštěl rozpoznávání nebo povely. Respektovat probíhající práci hlasového režimu a společná pravidla nerušení.
- Případné připravené zvukové prvky vést jako samostatné prostředky postavy; zachovat rozhodnutí neukládat trvale vygenerované audio odpovědí ani nezavádět audiohistorii.
