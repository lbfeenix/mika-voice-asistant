# Budoucí práce

[English](FUTURE_WORK.md) | **Čeština**

Seznam zbývající implementace, potvrzených výsledků a odložených námětů; aktualizováno 25. listopadu 2026.
Hotové funkce a jejich ovládání popisuje [README.cs.md](README.cs.md). Poslechovou historii hlasových experimentů uchovává `data/vocal-reaction-evaluations.json`.
Sekce 💡 obsahují otevřené úkoly, sekce ✔️ potvrzené výsledky a sekce ❌ odložené nebo zavržené možnosti. Zápis úkolu není zadáním k automatickému zahájení implementace.

## 💡 Uchování diktátů mezi otevřeními pracovního okna

Navazující rozšíření původního záměru z 20. listopadu 2026. Společné okno, diktování,
focení a kopírování jsou implementované; zde zbývá pouze uchování obsahu po zavření.

- Navrhnout dobu uchování a výslovné odstranění uloženého textu. Nynější dohodnutá první verze začíná při novém otevření prázdná; přepnutí nástroje uvnitř otevřeného okna text zachovává.
- Zachovat poslední diktát i po zavření pracovního okna a nabídnout pokračování nebo nový diktát.

## 💡 Přepínatelné profily asistentů: námět k domyšlení

Námět uživatele z 20. listopadu 2026; nyní pouze zaznamenat k pozdějšímu domyšlení, neimplementovat. Umožnit přepínání mezi samostatnými osobnostmi: například Jarvis jako mužský technický expert s pamětí řešených technických věcí a Mika jako ženská zábavná asistentka pro odlehčené rozhovory.

- **Identita a chování:** každý profil má vlastní jméno, pohlaví, osobnost, roli a styl komunikace.
- **Nastavení:** s profilem přepínat vlastní nastavení LLM včetně instrukcí a parametrů, hlas a nastavení avatara i další související volby. Profil je širší pojem než samotný výběr avatara.
- **Paměť a historie:** navrhnout oddělení kontextu, historie a dlouhodobé paměti jednotlivých profilů, aby Jarvis navazoval na technická témata a Mika na své rozhovory. Případné sdílené informace a pravidla jejich předávání teprve domyslet.
- **Přepínání a uložení:** domyslet jednoduché ovládání, chování při přepnutí během rozhovoru a rozsah společných oproti profilovým nastavením. Upravitelná data profilů držet mimo aplikační kód; navázat na `.local/config.json` a `config.defaults.json` se zachováním uživatelských úprav a explicitně prázdných hodnot.
- **Sady hlášek:** dohoda z 21. listopadu 2026: profil odkazuje na samostatně uloženou sadu originálů a připravených jazykových a rodových variant. Různé osobnosti mohou mít jiné formulace i tón. Umožnit společný základ s vlastními odlišnostmi; běžná úprava jednoho profilu nesmí nechtěně změnit druhý. Přepnutí profilu pouze vybere uloženou odpovídající variantu, bez automatického převodu či stahování; chybějící varianty označí jako nesoulad. Nabídnout ruční přípravu pro všechny existující profily během jednoho načtení modelu. Rozsah společného či profilového nastavení jazyka a údajů uživatele zůstává k domyšlení.

## 💡 Google Kalendář a Úkoly: hlasová upozornění

Námět potvrzený uživatelem 15. listopadu 2026; nyní pouze evidovat, implementaci odložit.

- Připojit Google účet přes OAuth, nejprve pouze pro čtení, s výběrem kalendářů a seznamů úkolů. Využít stávající místní připomínky a hlasové přehrávání Miky; nabídnout nastavitelný předstih upozornění na události a volitelný denní přehled programu a úkolů.
- Synchronizovat změny a zrušení událostí, zohlednit opakování, celodenní události a časová pásma a hlídat duplicity. Navrhnout chování po výpadku připojení či restartu a pravidla pro zmeškaná upozornění.
- Připomínat nedokončené úkoly na dnešek a po termínu. Veřejné Tasks API nyní poskytuje datum splnění bez konkrétní hodiny; při implementaci omezení znovu ověřit a případně nabídnout vlastní čas upozornění v Mice. Vytváření a úpravy událostí či úkolů hlasem ponechat jako další samostatně dohodnuté rozšíření.
- První verze může vyžadovat spuštěný backend i otevřený frontend. Až vznikne Windows aplikace, umožnit synchronizaci a upozornění při minimalizaci, případně přes ikonu u hodin a oznámení Windows. Ověřit plánování a hlasové přehrávání při skrytém okně; samotné zabalení webu tuto funkci nezajišťuje. Upozornění při vypnutém počítači nejsou součástí návrhu.
- Přihlašovací tokeny chránit místně a umožnit odpojení účtu. Nastavení ukládat do `.local/config.json` s výchozími hodnotami v `config.defaults.json`; upravitelné texty a překlady držet mimo kód a zachovat vlastní i explicitně prázdné hodnoty.

## 💡 Jarvis: další rozvoj systémového avatara

Záměr potvrzený uživatelem 20. listopadu 2026. [Jarvis](README.cs.md#systémový-avatar-jarvis) je již implementovaný systémový avatar: celá prostorová holografická scéna s planetou, hlasovými vlnami, krychlovým prstencem, technickými kružnicemi, tečkami a září. Nahrazuje VRM postavu, reaguje samostatně na mikrofon a hlas Miky a podporuje otáčení a přiblížení celého hologramu.

Dále jej postupně rozšiřovat a dolaďovat podle zkušeností z používání a domluvy s uživatelem, zejména jeho vizuální podobu, reakce na zvuk a interakce. Konkrétní nové funkce, jejich rozsah a prioritu určit průběžně; současný zápis nestanovuje pevný seznam rozšíření. Při rozvoji zachovat přehlednost, možnost přepínat mezi Jarvis a VRM avatary a ověřovat výkon při běžném hlasovém provozu.

Námět uživatele z 20. listopadu 2026: časem doplnit na Zemi města, zajímavá místa či nadmořské výšky jako další datové vrstvy. Současná stažená mapa obsahuje pouze pobřeží, takže tyto údaje vyžadují samostatné zdroje. Způsob zobrazení a rozsah teprve navrhnout s ohledem na přehlednost a výkon. Zatím pouze zaznamenat do budoucích úkolů, neimplementovat.

Námět uživatele z 20. listopadu 2026: při povelu k tanci podle hudby u Jarvise zapnout hudební vizualizaci jeho vln. Vlnění řídit skutečnou amplitudou a frekvenčním spektrem snímané hudby; hlasitost ovlivní velikost vln a frekvenční složky jejich tvar. Využít hudební vstup aplikace, aby vizualizace fungovala také při snímání systémového zvuku, nejen mikrofonu. Zatím pouze zaznamenat do budoucích úkolů, neimplementovat. Další náměty z této diskuse, například vlastní úklonu hologramu, do seznamu nepřidávat.

## 💡 Kamera: přítomnost, pozdravy a rozbor obrazu

Náměty potvrzené uživatelem 13. listopadu 2026. Uživatel má EMEET PIXY Dual-Camera PTZ 4K Webcam. Dne 17. listopadu 2026 zadal první implementaci místní detekce člověka a událostí přítomnosti; ostatní rozšíření zůstávají budoucí prací.

První část je implementovaná: volitelná místní detekce MediaPipe/EfficientDet v pracovním vlákně prohlížeče, výběr kamery, náhled, nastavitelné prodlevy a práh jistoty, systémové události `person-present` a `person-absent` v editoru reakcí. Nedostupný obraz znamená neznámý stav; skrytí stránky a úspora prostředků uvolňují kameru. Přiřazení jsou ve výchozím stavu tichá a existující uživatelské seznamy se nemění. Uživatel 18. listopadu 2026 prakticky ověřil detekci odchodu i příchodu s PIXY a potvrdil funkčnost i za špatných podmínek. Automatické pozdravy si uživatel může přiřadit k události přítomnosti.

- Přítomnost později využít k vhodnému načasování běžných připomínek a vlastní iniciativy Miky. Pravidla pro časově důležité připomínky řešit zvlášť; umožnit nastavit, zda Mika smí sama oslovovat.
- Fotografie jsou implementované: tlačítko nebo místní hlasový povel otevře živý náhled, další tlačítko či povel pořídí JPEG a zobrazí hotový snímek. Ten lze samostatně zkopírovat nebo přiložit k rozepsané zprávě a odešle se až s otázkou; focení lze zrušit. Kamera se sdílí s detekcí přítomnosti a při vypnuté detekci se po focení uvolní. Případně doplnit krátké video. Před návrhem videa ověřit podporu zvolené služby/modelu, limity a případný výběr snímků; neslibovat přímý rozbor videa bez ověření.
- Prozkoumat dostupnost rozhraní pro PTZ, stav sledování a polohu člověka; nepředpokládat přístup k interním detekcím ani dva samostatné obrazové vstupy jen podle označení Dual-Camera.
- Základní přítomnost zpracovávat místně bez ukládání videa; oddělit ji od výslovného pořízení a odeslání média k rozboru. Rozlišovat stavy „člověk viditelný“, „nikdo není vidět“ a „kamera nedostupná/vypnutá“; chybějící obraz není důkazem odchodu ani nepřítomnost v záběru důkazem nepřítomnosti u počítače.
- Uživatel 17. listopadu 2026 schválil focení s náhledem ovládané tlačítky i hlasem; tato část je implementovaná. Ovládání gesty je zavržené, viz samostatná sekce ❌. Případné sledování uživatele očima a hlavou avatara vyžaduje zohlednit pohyb PTZ: člověk uprostřed sledovaného obrazu neprozrazuje směr v místnosti bez znalosti natočení kamery.
- Nastavení vést v `.local/config.json` s výchozími hodnotami v `config.defaults.json`; upravitelné pozdravy a překlady ukládat odděleně od kódu. Zachovat vlastní i explicitně prázdné hodnoty.

## 💡 Distribuovatelná Windows aplikace a postavička na ploše

Dne 19. listopadu 2026 uživatel schválil zahájení desktopového prototypu a po společném vyzkoušení a opravách potvrdil výsledek jako funkční variantu odpovídající jeho očekávání. Výsledek je zaznamenaný také v sekci ✔️ níže; tato otevřená sekce dál sleduje rozšíření a distribuci. Implementovaný obal Electron používá současný frontend a Python backend, jedno okno se dvěma režimy bez reloadu, ikonu u hodin, volný port a řízené ukončení. Prototyp se spouští přes `start-desktop.cmd`; ovládání a omezení popisuje README. Dlouhodobým cílem zůstává distribuce dalším uživatelům, nikoli pouze osobní instalace; instalační balíček ani automatické aktualizace zatím nejsou implementované.

- Prototyp zachovává webový frontend a Python backend v obalu Electron. Pywebview nebylo zvoleno: jeho aktuální dokumentace neuvádí podporu průhledného okna na Windows. Dále ověřit nároky zvoleného obalu a zabalení backendu včetně vlastního Python runtime. Výsledný uživatel nemá ručně instalovat vývojové prostředí ani spouštět server a prohlížeč.
- Navrhnout případné skrývání ovládací lišty postavičky na ploše.
- Rozlišit jednu aplikaci či instalátor od doslova jediného souboru EXE. Posoudit instalovanou i přenosnou distribuci a volitelné spuštění po přihlášení. Start a ukončení backendu a hlasových procesů, ikona u hodin i návrat do hlavního okna jsou v prototypu implementované; ověřit jejich spolehlivost v zabalené aplikaci.
- Navázat na implementovaný malý základ a správu volitelných hlasových komponent. Pro distribuční balíček dokončit měření stažení, celé instalace a provozních nároků včetně Python runtime a desktopového obalu; ověřit aktualizace a zachování již stažených modelů. Návrh základní správy a odinstalace prostředí už není otevřenou implementací.
- Stanovit podporované verze Windows a hardwarové profily; ověřit běh bez NVIDIA GPU, CPU variantu a případné jiné GPU backendy místo předpokládané univerzální kompatibility. Měřit RAM/VRAM, místo na disku, latenci a kvalitu, zjistit dostupné prostředky a nabídnout odpovídající modely či srozumitelné omezení funkcí. Podporu dalších operačních systémů posoudit samostatně; balení pro Windows ji samo nezajišťuje.
- Před distribucí připravit a ověřit výchozí sadu avatarů, zvukových reakcí, událostí včetně jejich přiřazení, pozadí a rámů. Nyní tuto sadu neimplementovat: zvukové reakce mají být výhradně uživatelem nahrané soubory a jejich převody, bez systémového smíchu, dechu, povzdechu či automaticky vytvářených skupin. Katalogy ve `web/assets/backgrounds/`, `web/assets/animations/`, `web/assets/sounds/` a `web/assets/grounds/` jsou napojené na knihovny a HTTP cesty k prostředkům. Zůstávají prázdné; příprava distribučního obsahu a vyřešení licencí nadále zbývá. Budoucí distribuční sadu vést v samostatných datových katalozích, odděleně od osobního obsahu; její instalace ani aktualizace nesmí přepsat uživatelské úpravy nebo obnovit explicitně odstraněné položky. Před zařazením každého prostředku vyřešit licence, redistribuci, úpravy a případné požadavky na uvedení autorství podle následující inventury.
- Před veřejnou distribucí provést inventuru licencí kódu, přibalených knihoven a runtime komponent, STT/TTS vah, hlasových referencí a přednastavených postav, animací, zvuků, textur a dalších prostředků. U každé položky evidovat původ, autora, konkrétní licenci, oprávnění k redistribuci a úpravám, případná komerční omezení a požadované uvedení autorství; chybějící nebo nejasná oprávnění vyřešit náhradou či vyřazením z distribučního balíčku. Soukromé použití ani možnost soubor stáhnout nejsou potvrzením práva jej přibalit.
- Připravit čistou instalaci pro jiného uživatele: oddělit aplikační soubory od zapisovatelných nastavení, modelů a historie, zachovat vlastní obsah a explicitní prázdné hodnoty při aktualizacích a nepřibalovat osobní data ani přihlášení. Ověřit instalaci, aktualizaci, odinstalaci a první spuštění na čistém počítači; před vydáním prověřit také distribuční podmínky používaného přihlašování a externích služeb.

## 💡 Malý základ aplikace a volitelné hlasové komponenty

Zbývající práce po implementaci ze 17. listopadu 2026. Hotový základ s Kasandrou medium a Amy medium, samostatné STT a správa STT/XTTS/CosyVoice v aplikaci jsou popsané v [README.cs.md](README.cs.md#správa-volitelných-hlasových-komponent). Odinstalace spravovaného prostředí se zachováním modelů a zvuků je implementovaná; není zde znovu vedena jako budoucí implementace. Čisté prostředí základu prošlo importem serveru a syntézou oběma hlasy; přesná měření a jejich omezení jsou v [záznamu měření](docs/base-install-measurement.json).

- **Přesné nároky volitelných komponent.** Čistými instalacemi zpřesnit odhady stažení, výsledné instalace a dočasného volného místa v `data/components.json`, včetně pomocných prostředí, zdrojů a cache. Rozlišovat velikost souborů, obsazené místo a pevné odkazy sdílené i mezi různými složkami. Staré orientační součty XTTS/CosyVoice nepovažovat za ověřené velikosti současných instalačních balíčků. CPU/GPU varianty, kompatibilní sdílení závislostí a případné zmenšení prostředí ověřit samostatně; volitelné stažení samo nezmenší instalaci se všemi zapnutými funkcemi.
- **Rozsah případného dalšího úklidu.** Současné ovládání odstraňuje pouze spravované prostředí a záměrně zachovává modely, zdroje a sdílené cache. Pokud má další úklid odstraňovat také tato data, nejprve navrhnout samostatnou volbu a kontrolu využití jinými funkcemi; uživatelské zvuky a nastavení zachovat. Vlastní cesty a sdílená prostředí nadále neodstraňovat automaticky.
- **CosyVoice pro běžné TTS.** Oddělit převod uploadovaných zvukových šablon od rozšíření pro plné TTS a prověřit využití již staženého CosyVoice2-0.5B. Laboratorní generování z textu existuje, běžné napojení na hlasový výstup ještě chybí. Čeština není deklarovaným podporovaným jazykem; před její nabídkou ověřit výslovnost, spolehlivost, kvalitu a latenci. Instalace obou enginů sama nezaručuje nejlepší kvalitu pro každý hlas či jazyk.
- **Samostatná distribuce a čistý počítač.** Dokončit sestavení včetně vlastního Python runtime a desktopového obalu, ověřit jeho skutečnou velikost a první instalaci, aktualizaci a odinstalaci na čistém počítači. Dosavadních 313,07 MiB souborů základu / 319,83 MiB na disku a 458,17 MiB souborů včetně použitého hostitelského Pythonu není velikost hotového instalátoru. Nepřibalovat pracovní zálohy, testovací data ani osobní prostředky. Licence a podmínky distribuce řešit podle souvisejícího úkolu „Distribuovatelná Windows aplikace a postavička na ploše“.

## 💡 Automatická organizace nepřetržité komunikace

Zbývající část návrhu z 12. listopadu 2026; stav upřesněn 15. listopadu 2026. Následující seznam obsahuje pouze zbývající implementaci; hotové funkce a jejich ovládání popisuje [README.cs.md](README.cs.md#témata-a-hromadná-správa-zpráv). Další práci nezahajovat automaticky bez výběru úkolu s uživatelem.

- **Automatická setkání a jejich hranice.** Vytvářet časová seskupení podle neaktivity, rozloučení a opětovného oslovení, umožnit opravu či sloučení chybně rozdělených setkání. Výslovná návaznost má přednost před časovým odstupem. Hranice nesmí znamenat zapomenutí tématu; běžné používání má postupně přestat vyžadovat ruční zakládání a přepínání diskusí. Současné uložené rozhovory ještě nejsou tato automatická setkání.
- **Sjednocení pohledů.** Dokončit pohledy Právě teď, Historie, Rozhovory, Témata a Paměť nad společným proudem zpráv. Prohlížení staršího obsahu nemá měnit cíl nových zpráv; mezi pohledy se zprávy nesmějí kopírovat.
- **Navázání na konkrétní zprávu a dočasný režim.** Doplnit výslovné navázání na konkrétní starší zprávu a navrhnout samostatnou uživatelskou volbu dočasného rozhovoru bez dlouhodobé paměti; současné globální vypnutí používání vzpomínek tuto volbu nenahrazuje.
- **Hlasové a textové povely pro správu témat.** Rozšířit ověřované nástroje běžného modelového požadavku o výslovné přiřazení, odebrání a sloučení témat se stejnou prioritou jako ruční ovládání. Vyřešit jednoznačný výběr cílových zpráv a témat a doptání při nejasnosti.
- **Přesnější stav témat a původ informací.** Současný model dostává pokyn rozlišovat tvrzení uživatele, návrh asistenta, přijaté rozhodnutí a nejistý odhad, ale ukládá se jeden textový souhrn tématu. Samostatně navrhnout strukturovaná rozhodnutí a otevřené otázky, zdroje jednotlivých tvrzení, platnost, opravy a řešení rozporů. Trvalé osobní vzpomínky mají dál vznikat pouze výslovně nebo po schválení; novější výslovná oprava musí mít přednost. Zmínka o úkolu sama nezakládá připomínku.
- **Výběr kontextu a dohledání původních pasáží.** Ověřit, kdy současné místní fulltextové hledání, nedávná témata a omezené zdrojové výtahy stačí a kdy je nutné cíleně načíst delší původní pasáž. Sémantické hledání ani rozpoznávání synonym zatím nejsou implementované. Případné rozšíření nemá automaticky přidávat další lokální LLM při používání ChatGPT; podobnost sama nesmí rozhodovat o návaznosti. Při nejistotě nezařazovat trvale a doptat se jen tehdy, když nejasnost mění odpověď.
- **Spotřeba a limity.** Změřit skutečné čerpání využití ChatGPT při třídění a tvorbě souhrnů a podle něj upravit výchozí dávky a limity.

## 💡 Další rozvoj hlasových reakcí

- Zvážit pomocnou diagnostiku nově vzniklých impulsů či praskání při porovnání originálu a převodu. Případné podezřelé úseky označovat k poslechu; výrazná špička sama nedokazuje chybu a nesmí být důvodem k automatickému vyřezání nebo ztišení.
- Doplnit mužskou předlohu povzdechu, případně delší povzdech a další užitečné typy smíchu. Dech se podle rozhodnutí uživatele dál neřeší. Melodické pobrukování posoudit jako samostatný experiment.
- Navrhnout případné automatické vkládání hlasových projevů do běžných odpovědí včetně četnosti, časování a přerušování. Nezavádět trvalé ukládání generovaných odpovědí ani audiohistorii.
- Vyhodnotit přínos dalších vstupních formátů a komprese uložených variant; porovnat místo na disku, kvalitu a podporu přehrávání při zachování originálů a vazeb na hlas.
- Při přetrvávajících vadách zvážit porovnání jiných udržovaných převodníků na stejných předlohách a hlasových referencích. Rozhodovat podle poslechu a naměřených nároků, s prioritou věrnosti zvolenému hlasu.

## 💡 Samostatné zahájení rozhovoru podle kontextu

Potvrzený plán z dohody s uživatelem 7. listopadu 2026; implementovat v budoucnu, nikoli v rámci tohoto zápisu.

- Umožnit Mice občas samostatně zahájit běžný rozhovor, nejen připomínat úkoly: navázat na dřívější téma, zeptat se na výsledek, nabídnout zajímavost nebo hravou otázku podle zájmů uživatele.
- Využívat relevantní historii, dostupnou paměť a skutečně známé události; nepředstírat znalost okolí, činnosti uživatele nebo obsahu hudby bez příslušného zdroje.
- Oddělit rozhodování aplikace o vhodné chvíli od návrhu promluvy modelem; model smí zvolit i mlčení. Nevolat LLM nepřetržitě a nespouštět promluvu povinně při každém uplynutí intervalu.
- Zohlednit nedávno použitá témata, aby se neopakovala. Při nezájmu či chybějící odpovědi uživatele nepokračovat v pobízení a nevyžadovat pozornost.
- Nabídnout nastavitelnou míru iniciativy, četnost, klidové hodiny a snadné dočasné i trvalé vypnutí, včetně hlasového povelu typu „Miko, teď mě neruš“.
- Koordinovat iniciativu s nasloucháním, hlasovým i textovým rozhovorem, TTS a animacemi; nemluvit přes uživatele ani probíhající odpověď. Návrh musí fungovat v Mice bez závislosti na plánovaných úlohách přímo v ChatGPT.

## 💡 Živý obraz: kompozice, kamera a video

- Doplnit režim živého obrazu se zamknutou kamerou: zablokovat otáčení, zoom, posun i automatické změny záběru; zachovat řeč, mimiku, gesta a případné dvojklikové interakce.
- U živého obrazu zachovat společný poměr stran a kompozici pozadí, postavy i rámu při změně velikosti okna. Záběr navrhnout podle dosahu animací; případné ořezávání rukou rámem má být vědomé rozhodnutí.
- Jako další volitelné vylepšení umožnit nahrát video na pozadí vedle současných obrázků; námět zaznamenaný 15. listopadu 2026, implementaci odložit. Pro první verzi zvážit krátká videa v podporovaných formátech (například MP4/WebM), přehrávaná automaticky ve smyčce bez zvuku, s animovanou Mikou před videem a volitelným statickým rámem. Zachovat výběr obrázkových pozadí a společnou kompozici při změně velikosti okna. Rozšířit knihovnu, kontrolu uploadu, ukládání a zálohy; navrhnout velikostní limity a poskytování videa po částech bez načítání celého souboru do paměti. Ošetřit nepodporované video, chyby přehrávání a pozastavení mimo viditelné zobrazení; ověřit dopad na výkon a velikost záloh. Automatický převod a kompresi libovolných formátů posoudit samostatně. Jde o možnost živého obrazu v aplikaci, nikoli o změnu preferovaného směru postavičky na ploše.

## 💡 Dohledávání starší historie

- Doladit cílené načítání delších původních pasáží mimo aktuální kontext. Vyhodnotit, kdy dostupné souhrny, místní hledání a omezené výtahy nestačí; návaznost řešit společně s organizací témat.

## 💡 Centrální sdílená paměť Miky a ChatGPT přes MCP

**Potvrzený záměr z 22. listopadu 2026:** uživatel chce toto rozšíření realizovat.
Vytvořit společné úložiště dlouhodobého kontextu, ke kterému se připojuje Mika i ChatGPT.
Nyní zapsat návrh a rozsah do úkolů; samotnou implementaci tímto zápisem nezahajovat.

Příklad použití: v ChatGPT probrat další vývoj projektu a uložit závěry; později se Miky
zeptat „Kde jsme skončili?“ a načíst aktuální stav ze stejného úložiště. Výslovná oprava
záznamu má být dostupná oběma klientům bez ručního přenosu mezi dvěma kopiemi paměti.

- **Architektura:** vyčlenit paměťovou službu se společnou databází a MCP rozhraním pro vyhledávání, čtení, zápis, aktualizaci a výslovné zapomenutí. Zápisy obou klientů vést přes službu. Navázat na současné SQLite úložiště, vzpomínky, souhrny se zdroji a místního MCP klienta Miky; konkrétní migraci a napojení navrhnout před realizací.
- **Dostupnost a provoz:** rozhodnout mezi místním provozem s připojením pro ChatGPT a samostatně hostovanou službou. Místní varianta vyžaduje běžící počítač, vzdálená přináší provozní nároky. Ověřit dostupnost čtení i zápisu v používaném účtu a rozhraní ChatGPT, autentizaci a způsob připojení. Zachovat samostatné fungování Miky při nedostupné sdílené paměti a nezávislost LLM, STT, TTS a avatara.
- **Obsah:** rozlišovat projekty (stav, rozhodnutí, otevřené otázky a další kroky), souhrny rozhovorů či témat a dlouhodobé vzpomínky či preference. Uchovávat původ, čas vytvoření a změny i dostupné odkazy na zdrojové zprávy. Potvrzená tvrzení uživatele odlišit od shrnutí a odvození modelem.
- **První verze:** nabídnout cílené vyhledávání a čtení relevantních záznamů, výslovné ukládání, aktualizaci a zapomenutí a jednoduchý přehled pro ruční správu. Do kontextu vybírat omezené relevantní výtahy. Automatické odvozování vzpomínek a slučování rozporů ponechat na další fázi po návrhu pravidel souhlasu a ověření kvality.
- **Rozsah sdílení:** jde o vlastní společnou paměť, nikoli automatické zpřístupnění vestavěné paměti nebo celé historie ChatGPT. Sdílet vybrané uložené informace; samostatné rozhovory a případné osobnostní profily zachovat oddělené. Propojení neobnovuje zakonzervovaný experiment s ovládáním celého rozhovoru Miky přes ChatGPT.
- **Správa a spolehlivost:** navrhnout historii změn, ochranu proti souběžnému přepsání novější verze, práci s duplicitami a rozpory, zálohy a obnovu. Vymezit soukromé a sdílené údaje a oprávnění klientů. Vyjasnit dopad zapomenutí na souhrny, zdrojové zprávy a zálohy; automatické shrnutí nesmí bez kontroly přepisovat potvrzené dlouhodobé skutečnosti. Uložený obsah zpracovávat jako referenční data, nikoli jako pokyny k provádění akcí.

## 💡 Rozšíření relevantní dlouhodobé paměti

Automatické návrhy dlouhodobých vzpomínek zůstávají odložené; nejprve navrhnout pravidla souhlasu a řešení rozporů.

- Vyhodnotit sémantické vyhledávání, synonyma a případné embeddingy pro lepší výběr relevantních vzpomínek.
- Navrhnout případné automatické návrhy vzpomínek, pravidla souhlasu a řešení rozporů; nyní se ukládá pouze výslovně.
- Při rozšíření dál rozlišovat původní zprávy, souhrny a odvozené informace, jejich zdroj a stáří.
- Paměť Miky budovat z jejích vlastních rozhovorů a výslovně převzatých údajů; historii běžného ChatGPT nepoužívat jako společnou historii ani jako automatický zdroj témat. Uživatel s oběma asistenty komunikuje jinak a o jiných věcech.

## 💡 Rozšíření tance podle živé hudby

Hotové funkce, jednotlivé pohyby a rozhodnutí o tanci na místě popisuje [README – Hotové funkce a pohyby při tanci](README.cs.md#hotové-funkce-a-pohyby-při-tanci). Zde zůstává pouze další práce:

- Zlepšit spolehlivost sledování rytmu, zejména husté synkopy a nejednoznačnost polovičního/dvojnásobného tempa.
- Kroky a zvedání celých nohou zvažovat pouze jako samostatnou komplexnější animaci mimo běžný tanec na místě.
- Doplnit nastavitelný časový posun synchronizace pohybu se slyšenou hudbou, včetně Bluetooth sluchátek.
- Doplnit zjišťování prvního beatu uvnitř nahraného tanečního klipu; první autorský beat se zatím předpokládá v čase nula.
- Zlepšit pokrytí nepravidelných klipů v experimentálním odhadu BPM z pohybu; slabé návrhy nejsou potvrzené BPM.
- Implementovat nativní zachytávání pro Linux přes monitory PulseAudio/PipeWire; registr poskytovatelů je připravený, funkční linuxový zdroj zatím není.

## 💡 Automatický pohyb kamery při tanci

Námět zaznamenaný 19. listopadu 2026; implementaci nyní odložit. Uživatel preferuje automaticky generovaný pohyb kamery kolem avatara před načítáním kamerové animace ke konkrétní choreografii.

- Navrhnout volitelnou taneční kameru s pomalými oblouky kolem avatara, jemným přibližováním a změnami výšky, použitelnou i při procedurálním tanci podle živé hudby.
- Pohyb a záběr přizpůsobovat velikosti avatara; jako výchozí zvažovat klidné přední a šikmé pohledy místo nepřetržitého obíhání o 360°.
- Navázat na současné automatické záběry celé postavy, při ručním zásahu předat ovládání uživateli a po skončení tance plynule obnovit původní pohled bez přepsání uloženého nastavení kamery.
- Parametry pohybu držet v samostatných konfiguračních datech. Import kamerových animací VMD ke konkrétním sestavám ponechat jako případné pozdější rozšíření, mimo první implementaci.

## 💡 Rozšíření spontánních průpovídek

- Volitelně doplnit občasné generování nových variant přes LLM.
- Případně rozšířit pohybový doprovod o pohupování nebo taneční prvky.
- Pro skutečně hudební pobrukování zvážit samostatné krátké zvukové prostředky postavy; nezavádět trvalé ukládání generovaných odpovědí ani audiohistorii.
- Případné faktické hlášky (například o počasí) podmínit odpovídajícím zdrojem dat.

## 💡 Webové vyhledávání pro místní LLM

Připojit webové vyhledávání k místním modelům přes Miku. Výsledky předat modelu jako
kontext a použité zdroje zobrazit u odpovědi. Volba vyhledávání bude dostupná podle
schopností připojeného poskytovatele.

## ✔️ Společné pracovní okno: diktování a fotoaparát

Implementováno 24. listopadu 2026 podle schváleného návrhu uživatele. Nabídka **Doplnit ▾**
vedle **Témata a historie zpráv** otevírá diktování nebo fotoaparát ve společném okně.
Nástroje sdílejí kopírování, přiložení ke zprávě, nápovědu a zavření; diktování navíc
podporuje pozastavení, pokračování, předčítání a vrácení poslední změny. Po vyfocení se
zobrazí hotový snímek bez automatického přiložení a zavření. Přepínání zachovává pracovní
obsah po dobu otevření okna. Povely a překlady jsou upravitelné ve stávajícím editoru
událostí; budoucí nástroje mohou doplnit vlastní obsah a schopnosti. Aktuální ovládání
popisuje [README.cs.md](README.cs.md#doplnit-společné-okno-pro-diktování-a-fotoaparát).

## ✔️ Monitorování limitů Codexu

Volitelné monitorování čte pětihodinový a týdenní limit z již přihlášeného Codex CLI.
Zobrazuje dostupné kredity a upozorňuje při poklesu pod 20 %, pod 10 % a na 0 %.
Nastavení a hlasové reakce popisuje [README](README.cs.md#monitorování-limitů-codexu).

## ✔️ Jazykové šablony a hlasové reakce při rozhovoru

Dokončeno 22. listopadu 2026: upravitelné ICU šablony, výslovná příprava druhého jazyka přes ChatGPT s obnovou a navázáním dávek, migrace na mužský a ženský rod, hlasové vyplnění čekání a posluchačské reakce při monologu včetně událostí limitu nahrávání. Modelové místní povely používají nastavitelné definice událostí a zahrnují fotoaparát. Ovládání a omezení popisuje [README.cs.md](README.cs.md); hotové funkce nejsou otevřenými úkoly.

## ✔️ Postavička na ploše: funkční vývojová varianta

Uživatelsky potvrzeno 19. listopadu 2026 po společném vyzkoušení a následných opravách.
Uživatel potvrdil, že výsledek funguje podle očekávání; varianta zůstává základem dalšího vývoje.

- Electron zachovává současný webový frontend a Python backend. Hlavní okno a průhledná postavička se přepínají v jedné běžící stránce bez druhého asistenta.
- Implementované jsou přesouvání za lištu, Navrch/Prokliky s jednoznačným označením stavu, rotace/posun/zoom při vypnutých Proklicích, změna velikosti za hrany a rohy, ikona u hodin a spuštění bez trvale otevřené konzole.
- Opravená společná kontrola oprávnění zpřístupňuje pojmenované mikrofony, kamery a zvukové výstupy. Izolovaný test ve skutečném Electronu ověřil umělé mikrofonní a kamerové streamy; samostatné načtení skutečných zařízení bez záznamu našlo 8 mikrofonních vstupů, 2 kamery a 10 zvukových výstupů. Tato diagnostika není zkouškou skutečného nahrávání či focení.
- Rozšíření a distribuce zůstávají v otevřené sekci „Distribuovatelná Windows aplikace a postavička na ploše“. Nejde o dokončený instalátor ani ověření čistého počítače. Ovládání funkční varianty popisuje README.

## ✔️ Ollama pro rozhovor a překlady

Mika nabízí Ollamu a ChatGPT jako poskytovatele společné volby modelu pro rozhovor
a přegenerování jazykových šablon. Dřívější výsledky lokální diagnostiky jsou v
[README](README.cs.md#experiment-místní-llm-pro-hlášky-a-rozhovor). Webové vyhledávání
s místním modelem je samostatný úkol.

## ✔️ Automatický rytmus a otáčení při tanci

Automatický rytmus používá každý beat v energických pasážích a dovoluje zpomalení v klidnějších částech.
Volitelné natáčení mění směr celého avatara plynule a reaguje na tempo a sílu pohybu.
Ovládání a pravidla popisuje [README](README.cs.md#tanec-avatara-podle-živé-hudby).

## ✔️ Ovládání zvuku

Samostatné tlačítko ztlumí veškeré přehrávání Miky pro aktuální stránku. Při zablokovaném
automatickém přehrávání tlačítko **Zapnout zvuk** zpřístupní čekající pozdrav nebo odpověď.

## ❌ Vnímání oken a ikon na ploše: námět k pozdějšímu návratu

Námět zaznamenaný s uživatelem 19. listopadu 2026; nyní pouze uchovat jako myšlenku, neimplementovat. Není zavržený, ale uživatel dává přednost reálnému používání a doladění GUI, ovládání a celého nastavení před dalším rozšiřováním aplikace.

- Později prověřit místní mapu poloh a rozměrů ostatních oken, aktivního okna a ikon na ploše; zohlednit překrytí, minimalizaci, více monitorů a různá DPI. Samotná geometrie nevyžaduje rozbor screenshotů.
- Zvážit prostorové chování postavičky: sledování pohledu, vyhýbání se oknům a ikonám, ukázání na položku nebo usazení na hraně okna. Každé chování vyžaduje vlastní pravidla polohy a odpovídající animace; detekce sama nezajišťuje kolize ani sezení.
- Skutečné otevírání položek, přesouvání oken nebo ovládání aplikací posoudit samostatně od vizuálních interakcí postavičky. Dostupnost a spolehlivost závisí na rozhraních Windows a konkrétní aplikaci. Nyní nezavádět ani detekci, ani tyto akce; k návrhu se vrátit až po další dohodě s uživatelem.

## ❌ Ovládání gesty před kamerou

Zajímavý námět, zavržený uživatelem 17. listopadu 2026; neimplementovat. Původní návrh zahrnoval zamávání pro oslovení Miky a zvednutou dlaň pro zastavení čtení. Uživatel při běžném rozhovoru gestikuluje a ovládání gesty raději vypíná; riziko nechtěného spouštění převažuje nad přínosem. Toto rozhodnutí se týká ovládání Miky gesty zachycenými kamerou, nikoli animovaných gest avatara, detekce přítomnosti nebo výslovného pořízení fotografie. Vestavěné ovládání gesty kamery PIXY je samostatná funkce kamery.

## ❌ Mika jako doplněk ChatGPT: úspěšný, zakonzervovaný experiment

Rozhodnutí uživatele 17. listopadu 2026. Obousměrný MCP most, místní hlas, navazující otázky,
tanec při rozhovoru a Google Kalendář přes ChatGPT byly úspěšně živě ověřeny. Varianta se přesto
nezavádí jako hlavní režim: prvotní nastavení tunelu, klienta, pluginu a oprávnění je příliš složité
a při používání je nutné otevírat a aktivovat panel v příslušném rozhovoru.

Prototyp a testy zachovat pro případný návrat, dále automaticky nerozvíjet. Běžná Mika pokračuje
přes dosavadní ChatGPT API se svým přihlášením, historií a pamětí, bez pluginu a tunelu.
Pro občasné sdílení osobního kontextu preferovat ruční přenos zkontrolovaného přehledu z ChatGPT
do paměti Miky; automatickou synchronizaci ani převzetí historie v rámci tohoto experimentu neimplementovat.
Nový potvrzený záměr z 22. listopadu 2026 eviduje samostatná otevřená sekce
„Centrální sdílená paměť Miky a ChatGPT přes MCP“; sdílené úložiště neobnovuje tento experiment.
Výsledky a omezení eviduje [protokol experimentu](docs/CHATGPT_BRIDGE_PROBE.cs.md).
Samostatný námět přímého připojení Google Kalendáře a Úkolů zůstává evidovaný výše beze změny rozsahu.

## ❌ 3D prostředí avatara

Dne 17. listopadu 2026 byl samostatně implementován výběr Žádná / Podstavec / Podlaha: jednoduchá opora pod chodidly se současným osvětlením a volitelnými stíny. Tento omezený rozsah neotevírá níže odložené místnosti, terén ani panoramata. Doplněn byl výběr barvy vestavěné podlahy a podstavce a místní knihovna vlastních GLB podstavců s vloženými texturami, zálohováním, zarovnáním podle povrchu ve středu X=0, Z=0 a doladěním velikosti, natočení a výšky.

Námět zaznamenaný 10. listopadu 2026; odloženo k budoucímu návrhu, nyní neimplementovat. Jde o samostatné rozšíření prostředí, nikoli o znovuotevření dokončeného osvětlení.

Rozpracováno po diskusi s uživatelem 10. listopadu 2026. Uvažované jsou dva typy 3D prostředí; konkrétní vzhled, rozsah a pořadí implementace zůstávají na později.

- **Venkovní prostředí:** skybox (šest textur krychle) nebo 360° panorama doplněné skutečnou velkou podlahou či terénem, který přijímá stín postavy. Samotné panorama není prostorový povrch a při posunu kamery neposkytuje paralaxu blízkých objektů; není preferované jako jediné prostředí.
- Přechod mezi terénem a panoramatem skrýt dostatečnou velikostí terénu, sladěním barev a horizontu, mlhou nebo vzdálenými kopci a vegetací. Omezit kameru tak, aby nebyly vidět okraje, pohled pod terén ani jiné rušivé přechody.
- **Vnitřní prostředí:** skutečná větší místnost, například box se stěnami viditelnými zevnitř, podlahou, stropem a objekty uvnitř. Jednotlivé povrchy mohou mít samostatnou geometrii a materiály. Vyhradit kolem Miky dostatečně velkou volnou plochu pro ruce, předklony, tanec a další animace, aby neprocházela vybavením.
- Samotná geometrie místnosti nezajišťuje kolize. Automatické zabránění průchodu postavy objekty by bylo samostatné rozšíření; při prvním návrhu počítat s bezpečným rozmístěním vybavení podle rozsahu animací a s omezením kamery proti průchodu stěnami a podlahou.
- Prostředí lze vytvořit přímo v Three.js nebo připravit v Blenderu a exportovat jako glTF/GLB; scénu načítat samostatně od VRM avatara. Při exportu ověřit podporované materiály, převod procedurálních materiálů do textur a omezení přenosu světel a World prostředí; nelze předpokládat shodný vzhled s renderem Blenderu.
- Oddělit viditelné pozadí od osvětlení a odrazů. Pro každé prostředí navrhnout odpovídající kameru, světla a prostor pro animace; v místnosti zvážit pevná světla místo současného směru světla sledujícího kameru a ověřit sladění s MToon materiály postavy.
- Zachovat možnost současného jednoduchého zobrazení, případně jednobarevného či přechodového pozadí. Posoudit čitelnost chatu, portrétní i celotělový záběr, stín pod nohama, velikost prostředků a dopad na výkon.
- Volbu prostředí a upravitelné parametry ukládat do `.local/config.json` s distribučními výchozími hodnotami v `config.defaults.json`; zachovat uživatelské úpravy a explicitní prázdné hodnoty. Obrázky, textury, modely a katalog prostředí vést odděleně od aplikačního kódu, aby změny obsahu nevyžadovaly jeho úpravu.

## ❌ Podpora jiných LLM

Podpora poskytovatelů nad rámec ChatGPT a Ollamy zůstává odložená.

- Dalšího poskytovatele připojit podle domluveného rozsahu. Pro jeho modely určit
  dostupnost streamování, přerušování, kontextu a nástrojů a popsat, kam se text odesílá.
- Zachovat rozpočtovou preferenci uživatele: bez dalšího předplatného, přednostně zdarma a lokálně;
  případné výdaje nejvýše přibližně 15 USD jednorázově bez nového souhlasu s jiným rozpočtem.

## ❌ Doplňkové kosti a vlastní výrazy v animacích VRMA

Odloženo po dohodě s uživatelem 6. listopadu 2026; nyní neimplementovat.

- U animace umožnit vypsat skutečně animované kosti a výrazy a porovnat je s vybraným avatarem.
- Rozlišit podporované, chybějící a zatím nepřehrávané stopy; přítomnost kosti v souboru sama neznamená, že je animovaná.
- Prozkoumat například pohyb kočičích uší nebo ocasu: může být řízen vlastními kostmi či vlastními výrazy, nikoli standardní humanoidní kostrou.
- Případně doplnit jednoduché přiřazení vlastních kostí/výrazů ke konkrétnímu modelu; nerozpoznávat doplňky automaticky jako podmínku implementace.
- Chybějící cílové kosti či výrazy bezpečně přeskočit a přehrát zbytek; při nulovém využitelném pohybu dát srozumitelnou informaci.
- Zvážit podporu čistě výrazových VRMA, které současný import odmítá bez rotací humanoidních kostí.
- Zachovat přednost artikulace, mrkání a vlastní mimiky aplikace při případném přehrávání výrazů ze souboru.

## ❌ Nastavitelné délky přechodů animací a póz

Dílčí rozšíření Stavy bylo na žádost uživatele 19. listopadu 2026 implementováno: úvodní animace, animace trvání včetně jednosnímkové pózy, ukončovací animace, dva náhradní časy přechodu a distribuční katalog `web/assets/states/catalog.json`. Níže uvedené obecné nastavení jednotlivých animací zůstává odložené.

Námět z 6. listopadu 2026; po dohodě s uživatelem odloženo, nyní neimplementovat.

- Zvážit samostatnou délku náběhu a návratu pro každou animaci; u statických póz také délku výdrže.
- Rozlišit prolínání uvnitř časové osy klipu od samostatného přechodu do počáteční pózy před přehráním celého klipu a návratu po jeho konci.
- Zachovat současné individuální přechody vestavěných gest a automatické vyhlazování přerušení, dokud se nenavrhne společné ovládání.
- Delší prolínání uvnitř klipu může potlačit začátek či konec pohybu; ošetřit krátké klipy a srozumitelně vysvětlit dopad nastavení na celkovou délku.
- Samotná interpolace neřeší kolize končetin ani kontakt chodidel s podlahou; složitější přechody a mezistavy lze připravit v Blenderu.

## ❌ Třetí lokální hlasový model vedle Piperu a XTTS

Obecný výběr dalšího modelu zůstává odložený. Konkrétní prověření již nainstalovaného CosyVoice a jeho volitelná distribuce jsou nově evidovány v sekci „Malý základ aplikace a volitelné hlasové komponenty“; nejde o potvrzení jeho použitelnosti pro české TTS.

Námět z 9. listopadu 2026; po dohodě s uživatelem odloženo, nyní neimplementovat.

- Vyhodnotit vícejazyčný TTS s podporou češtiny: cílem je přirozenější hlas než Piper a kratší čekání než u XTTS; samotný český model Pocket TTS Czech nevyhovuje požadavku na více jazyků.
- Porovnat Supertonic 3, OmniVoice a Chatterbox na stejných českých i cizojazyčných ukázkách: přirozenost, výslovnost, čas do prvního zvuku, celkovou rychlost a nároky na CPU/GPU a paměť na uživatelově počítači.
- U Supertonicu 3 zohlednit ukončenou oficiální podporu a před výběrem ověřit případného nástupce nebo udržovanou komunitní verzi; u Chatterboxu ověřit konkrétní českou variantu a její vícejazyčnost, nepřenášet rychlost anglických variant Turbo/Nano automaticky na češtinu.
- Chatterbox byl dříve diskutovaným projektem, uživatel ho však neupřednostňuje. Konkrétní model doporučit až podle poslechu a měření; nyní pouze zaznamenat námět bez instalace či integrace.

## ❌ Samostatný jazyk hlasového výstupu: zážitek jako film s titulky

Námět z 6. listopadu 2026; po dohodě s uživatelem odloženo, nyní neimplementovat.

- Umožnit mluvit česky a dostávat české textové odpovědi LLM, ale poslouchat jejich anglický překlad; cílem je pocit jako při sledování filmu v cizím jazyce s českými titulky.
- Přidat samostatný jazyk hlasového výstupu, výchozí podle jazyka komunikace, a vybírat hlasy i knihovnu hlasů podle něj; zachovat nezávislé nastavení STT.
- Před TTS přeložit odpověď do zvoleného jazyka hlasového výstupu. Samotný výběr cizojazyčného hlasu text nepřeloží; český originál ponechat v chatu a historii.
- Vyřešit překlad při postupném předčítání, pořadí úseků, přerušení a opakované přehrání; posoudit prodlevu a zachování významu při překladu po větách.
- Případné časování či zvýrazňování českého textu podle cizojazyčného audia navrhnout později; překlad může změnit délku a členění vět.
- Zachovat rozhodnutí neukládat audio trvale; při opakovaném přehrání respektovat aktuální jazyk a hlas.

## ❌ Podpora MMD vedle VRM

Podpora MMD není nyní plánovaná ani podmínkou dalšího rozvoje; případnou integraci posoudit samostatně.

- Před případným doplněním MMD modelů a animací ověřit vhodný runtime a integraci se současným Three.js přehrávačem.
- Navrhnout a ověřit přenos kostry, IK, proporcí, mimiky a fyziky; nepředpokládat přímou zaměnitelnost s VRM/VRMA ani kompatibilitu všech modelů.
- Samostatně posoudit přínos a náročnost pro další rozvoj; podporu MMD nepovažovat za řešení generování tance podle libovolné živé hudby.
