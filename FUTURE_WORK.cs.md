# Budoucí práce

[English](FUTURE_WORK.md) | **Čeština**

Poznámka z dohody s uživatelem, 5. listopadu 2026.
Jde o odložené úkoly k budoucímu řešení, nikoli o zadání k okamžité implementaci.
Při zápisu této poznámky se aplikační kód nemění.

## Prostorovější osvětlení a stíny avatara

Možné vylepšení zaznamenané 9. listopadu 2026; nízká priorita, po dohodě s uživatelem odloženo, nyní neimplementovat.

- Zvážit úpravu poměru celkového a směrového osvětlení, aby avatar působil méně ploše.
- Prozkoumat vržené stíny mezi částmi postavy a jemný stín pod nohama; zohlednit materiály konkrétního modelu a dopad na výkon.
- Konkrétní vzhled a rozsah případné implementace doladit až při návratu k tomuto námětu.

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


## Třetí lokální hlasový model vedle Piperu a XTTS

Námět z 9. listopadu 2026; po dohodě s uživatelem odloženo, nyní neimplementovat.

- Vyhodnotit vícejazyčný TTS s podporou češtiny: cílem je přirozenější hlas než Piper a kratší čekání než u XTTS; samotný český model Pocket TTS Czech nevyhovuje požadavku na více jazyků.
- Porovnat Supertonic 3, OmniVoice a Chatterbox na stejných českých i cizojazyčných ukázkách: přirozenost, výslovnost, čas do prvního zvuku, celkovou rychlost a nároky na CPU/GPU a paměť na uživatelově počítači.
- U Supertonicu 3 zohlednit ukončenou oficiální podporu a před výběrem ověřit případného nástupce nebo udržovanou komunitní verzi; u Chatterboxu ověřit konkrétní českou variantu a její vícejazyčnost, nepřenášet rychlost anglických variant Turbo/Nano automaticky na češtinu.
- Chatterbox byl dříve diskutovaným projektem, uživatel ho však neupřednostňuje. Konkrétní model doporučit až podle poslechu a měření; nyní pouze zaznamenat námět bez instalace či integrace.

## Generované sady smíchu a dalších hlasových reakcí

Námět z 9. listopadu 2026; uživatel chce později vyzkoušet, nyní neinstalovat ani neimplementovat.

- Vyzkoušet Bark, Chatterbox Turbo, případně jiný generátor, pro smích, uchechtnutí, povzdechy a další neverbální lidské zvuky; podpora češtiny pro tento experiment není nutná.
- Generování nemusí probíhat v reálném čase: předem vytvořit sadu více variant pro aktuálně vybraný hlas, uložit ji a při rozhovoru varianty opakovaně používat a střídat. Po přípravě lze generátor uvolnit z GPU paměti.
- Uživatel nemá studio ani lidi s odpovídajícími hlasy; vlastní nahrávání ani shánění nesourodých stažených nahrávek není preferovaná cesta.
- Nejprve udělat malý poslechový experiment pro jeden hlas. Ověřit přirozenost, podobnost s hlasem řeči, dobu přípravy a nároky na disk a CPU/GPU; automatickou přípravu sad navrhnout až podle výsledků.
- Bark sám nezaručuje shodu s vybraným hlasem Piperu nebo XTTS a oficiálně nepodporuje vlastní klonování hlasu. Porovnat vhodné hlasové předvolby, případně generátor s klonováním nebo následnou konverzi hlasu.
- Zvážit Bark Small a využití kompatibilních existujících závislostí, aby zbytečně nepřibývala další velká GPU instalace. Před instalací ověřit skutečné velikosti a kompatibilitu.
- Sady a jejich katalog držet odděleně od aplikačního kódu a přiřazovat ke konkrétnímu hlasu a nastavení. Jde o opakovaně použitelné reakce, nikoli trvalou audiohistorii odpovědí; rozhodnutí níže zůstává v platnosti.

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

Základ je implementovaný: místní analýza, mikrofon/sdílený zvuk/WASAPI, procedurální tanec s IK nohou,
nahrané taneční klipy podle BPM, ovládání a diagnostiku v Nastavení rozhovoru a ukládání hudebních voleb.
Aktuální chování, nastavení a omezení popisuje [README – Tanec avatara podle živé hudby](README.cs.md#tanec-avatara-podle-živé-hudby).
Automatické ukládání editoru animací je rovněž hotové a popsané v [README – Náhodné a situační VRMA animace](README.cs.md#náhodné-a-situační-vrma-animace).

Zbývá:

- Vizuálně ověřit rozšířený pohyb a jeho doladění na uživatelově avatarovi: měkký obrat podřepu, zeslabení při ztrátě důvěry, souměrnost a návaznost tempa. Ověřit také další postavy a proporce; automatické testy kostry nenahrazují vizuální posouzení.
- Vyhodnotit další skutečnou hudbu a zlepšovat spolehlivost sledování rytmu, zejména husté synkopy a nejednoznačnost polovičního/dvojnásobného tempa. Oprava na ukázce Alok – Love Again a syntetické testy jsou hotové, širší ověření zůstává otevřené.
- Rozšířit taneční prvky a choreografii o kroky a přechody se střídavým zvedáním chodidel; současná IK zachovává kontakt chodidel s podlahou.
- Doplnit nastavitelný časový posun synchronizace pohybu se slyšenou hudbou, včetně Bluetooth sluchátek. Nastavitelné podržení tempa, zeslabování a náběh/zastavení už jsou implementované.
- Doplnit zjišťování prvního beatu uvnitř nahraného tanečního klipu a automatické určování jeho BPM; nyní se BPM zadává ručně a první autorský beat se předpokládá v čase nula.
- Implementovat nativní zachytávání pro Linux přes monitory PulseAudio/PipeWire; registr poskytovatelů je připravený, funkční linuxový zdroj zatím není.
- Rozšířit ověření sdíleného zvuku na další kombinace prohlížečů a zařízení. Dosavadní uživatelské ověření a omezení Firefoxu jsou popsané v README.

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

Aktuální chování a nastavení popisuje [README – Krátké spontánní průpovídky](README.cs.md#krátké-spontánní-průpovídky).

Zbývá:

- Používáním doladit četnost, pestrost hlášek a jejich podání zvoleným hlasem.
- Volitelně doplnit občasné generování nových variant přes LLM.
- Případně rozšířit pohybový doprovod o pohupování nebo taneční prvky.
- Pro skutečně hudební pobrukování zvážit samostatné krátké zvukové prostředky postavy; nezavádět trvalé ukládání generovaných odpovědí ani audiohistorii.
- Případné faktické hlášky (například o počasí) podmínit odpovídajícím zdrojem dat.

## Reakce na události

Společný seznam systémových a vlastních událostí, přesun spouštěčů z animací a návazné reakce Chyba/Zamítnutí jsou implementované; nastavení popisuje [README – Reakce na události](README.cs.md#reakce-na-události).

- Používáním doladit výchozí repliky, časování a rozsah automatických událostí.
- Po ověření převodu starších konfigurací zvážit odstranění nepoužívaných historických klíčů z metadat a jazykových profilů. Zatím je uchovat pro kompatibilitu; runtime má pouze jednu cestu spouštění.
