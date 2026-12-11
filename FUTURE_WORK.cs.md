# Budoucí práce

[English](FUTURE_WORK.md) | **Čeština**

Seznam otevřených úkolů a odložených námětů. Aktualizováno 10. prosince 2026.
Hotové funkce a jejich ovládání popisuje [README.cs.md](README.cs.md). Poslechovou historii hlasových experimentů uchovává `data/vocal-reaction-evaluations.json`.
Sekce 💡 obsahují otevřené úkoly, ✔️ dokončené záměry a ❌ odložené nebo zavržené možnosti. Zápis úkolu není zadáním k automatickému zahájení implementace.

## 💡 Automatická organizace nepřetržité komunikace

Zbývající část návrhu z 12. listopadu 2026; stav upřesněn 15. listopadu 2026. Následující seznam obsahuje pouze zbývající implementaci; hotové funkce a jejich ovládání popisuje [Témata a hromadná správa zpráv](docs/conversation.cs.md#témata-a-hromadná-správa-zpráv). Další práci nezahajovat automaticky bez výběru úkolu s uživatelem.

- **Hranice automaticky zahájených rozhovorů.** Posoudit rozloučení a opětovné oslovení jako další signály vedle nastavitelné pauzy. Navrhnout opravu či sloučení rozhovorů oddělených chybnou hranicí.
- **Dočasný režim.** Navrhnout samostatnou uživatelskou volbu dočasného rozhovoru bez dlouhodobé paměti; současné globální vypnutí používání paměti tuto volbu nenahrazuje.
- **Další operace s tématy.** Případné hlasové odebrání vazby nebo sloučení témat samostatně upřesnit. Výběr jednotlivých zpráv a hromadné přiřazování ponechat v ručním ovládání.
- **Přesnější stav témat a původ informací.** Současný model dostává pokyn rozlišovat tvrzení uživatele, návrh asistenta, přijaté rozhodnutí a nejistý odhad, ale ukládá se jeden textový souhrn tématu. Samostatně navrhnout strukturovaná rozhodnutí a otevřené otázky, zdroje jednotlivých tvrzení, platnost, opravy a řešení rozporů. Osobní údaje se mají dál ukládat do dlouhodobé paměti pouze výslovně nebo po schválení; novější výslovná oprava musí mít přednost. Zmínka o úkolu sama nezakládá připomínku.
- **Výběr kontextu a dohledání původních pasáží.** Ověřit, kdy současné místní fulltextové hledání, nedávná témata a omezené zdrojové výtahy stačí a kdy je nutné cíleně načíst delší původní pasáž. Sémantické hledání ani rozpoznávání synonym zatím nejsou implementované. Případné rozšíření nemá automaticky přidávat další lokální LLM při používání ChatGPT; podobnost sama nesmí rozhodovat o návaznosti. Při nejistotě nezařazovat trvale a doptat se jen tehdy, když nejasnost mění odpověď.
- **Spotřeba a limity.** Změřit skutečné čerpání využití ChatGPT při třídění a tvorbě souhrnů a podle něj upravit výchozí dávky a limity.

## 💡 Automatický pohyb kamery při tanci

Námět zaznamenaný 19. listopadu 2026; implementaci nyní odložit. Uživatel preferuje automaticky generovaný pohyb kamery kolem avatara před načítáním kamerové animace ke konkrétní choreografii.

- Navrhnout volitelnou taneční kameru s pomalými oblouky kolem avatara, jemným přibližováním a změnami výšky, použitelnou i při procedurálním tanci podle živé hudby.
- Pohyb a záběr přizpůsobovat velikosti avatara; jako výchozí zvažovat klidné přední a šikmé pohledy místo nepřetržitého obíhání o 360°.
- Navázat na současné automatické záběry celé postavy, při ručním zásahu předat ovládání uživateli a po skončení tance plynule obnovit původní pohled bez přepsání uloženého nastavení kamery.
- Parametry pohybu držet v samostatných konfiguračních datech. Import kamerových animací VMD ke konkrétním sestavám ponechat jako případné pozdější rozšíření, mimo první implementaci.

## 💡 Centrální sdílená paměť Miky a ChatGPT přes MCP

**Potvrzený záměr z 22. listopadu 2026:** uživatel chce toto rozšíření realizovat.
Vytvořit společné úložiště dlouhodobého kontextu, ke kterému se připojuje Mika i ChatGPT.

Přehled Znalosti už poskytuje ruční správu projektů a paměti v [SQLite](https://sqlite.org/).
Zbývá navrhnout sdílené rozhraní pro čtení i zápis, připojení ke konkrétnímu účtu ChatGPT
a dlouhodobý provoz. [Mapa znalostí, Paměť a projekty](docs/conversation.cs.md#mapa-znalostí-paměť-a-projekty).

Příklad použití: v ChatGPT probrat další vývoj projektu a uložit závěry; později se Miky
zeptat „Kde jsme skončili?“ a načíst aktuální stav ze stejného úložiště. Výslovná oprava
záznamu má být dostupná oběma klientům bez ručního přenosu mezi dvěma kopiemi paměti.

- **Architektura:** vyčlenit paměťovou službu se společnou databází a MCP rozhraním pro vyhledávání, čtení, zápis, aktualizaci a výslovné zapomenutí. Zápisy obou klientů vést přes službu. Navázat na současné SQLite úložiště, paměť, souhrny se zdroji a místního MCP klienta Miky; konkrétní migraci a napojení navrhnout před realizací.
- **Dostupnost a provoz:** rozhodnout mezi místním provozem s připojením pro ChatGPT a samostatně hostovanou službou. Místní varianta vyžaduje běžící počítač, vzdálená přináší provozní nároky. Ověřit dostupnost čtení i zápisu v používaném účtu a rozhraní ChatGPT, autentizaci a způsob připojení. Zachovat samostatné fungování Miky při nedostupné sdílené paměti a nezávislost LLM, STT, TTS a avatara.
- **Obsah:** rozlišovat projekty (stav, rozhodnutí, otevřené otázky a další kroky), souhrny rozhovorů či témat a dlouhodobě uložené údaje či preference. Uchovávat původ, čas vytvoření a změny i dostupné odkazy na zdrojové zprávy. Potvrzená tvrzení uživatele odlišit od shrnutí a odvození modelem.
- **První verze:** zpřístupnit cílené vyhledávání a čtení vybraného obsahu ze Znalostí. Doplnit výslovné ukládání, aktualizaci a zapomenutí přes MCP. Do kontextu vybírat omezené relevantní výtahy. Automatické odvozování obsahu paměti a slučování rozporů ponechat na další fázi po návrhu pravidel souhlasu a ověření kvality.
- **Rozsah sdílení:** jde o vlastní společnou paměť, nikoli automatické zpřístupnění vestavěné paměti nebo celé historie ChatGPT. Sdílet vybrané uložené informace; samostatné rozhovory a případné osobnostní profily zachovat oddělené. Propojení neobnovuje zakonzervovaný experiment s ovládáním celého rozhovoru Miky přes ChatGPT.
- **Správa a spolehlivost:** navrhnout historii změn, ochranu proti souběžnému přepsání novější verze, práci s duplicitami a rozpory, zálohy a obnovu. Vymezit soukromé a sdílené údaje a oprávnění klientů. Vyjasnit dopad zapomenutí na souhrny, zdrojové zprávy a zálohy; automatické shrnutí nesmí bez kontroly přepisovat potvrzené dlouhodobé skutečnosti. Uložený obsah zpracovávat jako referenční data, nikoli jako pokyny k provádění akcí.

## 💡 Další rozvoj hlasových reakcí

- Zvážit pomocnou diagnostiku nově vzniklých impulsů či praskání při porovnání originálu a převodu. Případné podezřelé úseky označovat k poslechu; výrazná špička sama nedokazuje chybu a nesmí být důvodem k automatickému vyřezání nebo ztišení.
- Doplnit mužskou předlohu povzdechu, případně delší povzdech a další užitečné typy smíchu. Dech se podle rozhodnutí uživatele dál neřeší. Melodické pobrukování posoudit jako samostatný experiment.
- Navrhnout případné automatické vkládání hlasových projevů do běžných odpovědí včetně četnosti, časování a přerušování. Nezavádět trvalé ukládání generovaných odpovědí ani audiohistorii.
- Vyhodnotit přínos dalších vstupních formátů a komprese uložených variant; porovnat místo na disku, kvalitu a podporu přehrávání při zachování originálů a vazeb na hlas.
- Při přetrvávajících vadách zvážit porovnání jiných udržovaných převodníků na stejných předlohách a hlasových referencích. Rozhodovat podle poslechu a naměřených nároků, s prioritou věrnosti zvolenému hlasu.

## 💡 Distribuovatelná Windows aplikace a postavička na ploše

Cílem je připravit instalační balíček a aktualizace pro další uživatele.

- Ověřit nároky [Electronu](https://www.electronjs.org/) a zabalit backend včetně vlastního prostředí [Pythonu](https://www.python.org/), aby uživatel nemusel
  ručně instalovat vývojové prostředí ani spouštět server a prohlížeč.
- Navrhnout případné skrývání ovládací lišty postavičky na ploše.
- Rozlišit jednu aplikaci či instalátor od doslova jediného souboru EXE. Posoudit instalovanou i přenosnou distribuci a volitelné spuštění po přihlášení. V zabalené aplikaci prověřit životní cyklus backendu a hlasových procesů, ikonu u hodin a návrat do hlavního okna.
- Pro distribuční balíček dokončit měření stažení, celé instalace a provozních nároků včetně Python runtime a desktopového obalu. Ověřit aktualizace a zachování již stažených modelů.
- Stanovit podporované verze Windows a hardwarové profily; ověřit běh bez NVIDIA GPU, CPU variantu a případné jiné GPU backendy místo předpokládané univerzální kompatibility. Měřit RAM/VRAM, místo na disku, latenci a kvalitu, zjistit dostupné prostředky a nabídnout odpovídající modely či srozumitelné omezení funkcí. Podporu dalších operačních systémů posoudit samostatně; balení pro Windows ji samo nezajišťuje.
- Před distribucí připravit a ověřit výchozí sadu avatarů, zvukových reakcí, událostí včetně jejich přiřazení, pozadí a rámů. Nyní tuto sadu neimplementovat: zvukové reakce mají být výhradně uživatelem nahrané soubory a jejich převody, bez systémového smíchu, dechu, povzdechu či automaticky vytvářených skupin. Distribuční sadu vést v samostatných datových katalozích, odděleně od osobního obsahu; její instalace ani aktualizace nesmí přepsat uživatelské úpravy nebo obnovit explicitně odstraněné položky. Před zařazením každého prostředku vyřešit licence, redistribuci, úpravy a případné požadavky na uvedení autorství podle následující inventury.
- Před veřejnou distribucí provést inventuru licencí kódu, přibalených knihoven a runtime komponent, STT/TTS vah, hlasových referencí a přednastavených postav, animací, zvuků, textur a dalších prostředků. U každé položky evidovat původ, autora, konkrétní licenci, oprávnění k redistribuci a úpravám, případná komerční omezení a požadované uvedení autorství; chybějící nebo nejasná oprávnění vyřešit náhradou či vyřazením z distribučního balíčku. Soukromé použití ani možnost soubor stáhnout nejsou potvrzením práva jej přibalit.
- Připravit čistou instalaci pro jiného uživatele: oddělit aplikační soubory od zapisovatelných nastavení, modelů a historie, zachovat vlastní obsah a explicitní prázdné hodnoty při aktualizacích a nepřibalovat osobní data ani přihlášení. Ověřit instalaci, aktualizaci, odinstalaci a první spuštění na čistém počítači; před vydáním prověřit také distribuční podmínky používaného přihlašování a externích služeb.

## 💡 Google Kalendář a Úkoly: hlasová upozornění

Námět potvrzený uživatelem 15. listopadu 2026.

- Vytváření a úpravy událostí či úkolů hlasem ponechat jako další samostatně dohodnuté rozšíření.
- Pro distribuovatelnou aplikaci pro Windows zajistit synchronizaci a doručování upozornění i při
  minimalizovaném nebo skrytém okně. Zohlednit hlasové přehrávání, ikonu u hodin a oznámení Windows.
  Upozornění při vypnutém počítači jsou mimo rozsah návrhu.

## 💡 Hlasové ovládání nastavení Miky

Návrh z 9. prosince 2026. Umožnit běžné změny nastavení přirozeným hlasovým i textovým povelem.
Navázat na [volně formulované místní povely](docs/conversation.cs.md#volně-formulované-místní-povely-přes-model).
Model vybere zamýšlenou akci a její parametry. Mika změnu ověří, uloží a potvrdí až po úspěchu.

- **Katalog nastavení.** Použít společný popis položek pro formulář a místní nástroje. U každé položky
  uvést význam, typ, přípustné hodnoty nebo způsob získání aktuální nabídky a povolené operace.
  Zpřístupnit celý katalog výslovně povolených položek jedním nástrojem pro zjištění voleb a jedním
  pro změny. Do kontextu modelu předávat jen relevantní část. Citlivé hodnoty, interní volby a přímý
  přístup ke konfiguračnímu souboru ponechat mimo toto rozhraní.
- **Přepnutí modelu rozhovoru.** Vybírat z aktuálně dostupných modelů a při více shodách se doptat.
  Změnu poskytovatele a modelu použít od dalšího dotazu ve stejném rozhovoru. Zachovat stávající
  potvrzení předání kontextu při přechodu na cloud. Doplnit přesný místní povel pro přepnutí i bez
  podpory nástrojů v právě vybraném modelu. [Výběr poskytovatele a modelu](docs/model-providers.cs.md#výběr-poskytovatele-a-modelu)
- **Rozhraní MCP.** První verzi postavit na místních nástrojích Miky. Pokud budou změny potřebovat
  externí asistenti, zvážit MCP jako další rozhraní nad stejným katalogem a stejnými pravidly.
- **Společné provedení změn.** Ruční i hlasové změny vést stejnou cestou pro kontrolu, uložení
  a aktualizaci rozhraní. Související hodnoty ověřit a uložit společně, aby chyba jedné hodnoty
  nezpůsobila částečnou změnu.
- **Vzhled jako první krok.** Začít motivem a barvou, například „Miko, dej tomu tyrkysovou“.
  Uloženou změnu ihned promítnout do otevřeného okna. Potom stejnou cestu použít pro přepínání LLM.
  [Vzhled aplikace](docs/settings.cs.md#vzhled-aplikace)

## 💡 Hudební přehrávač a ovládání hudby

**Vysoká priorita.** Jako první rozjet místní MP3 přehrávač a připojit k němu samostatný efektový modul. Další prioritní zdroj je YouTube Music. SoundCloud a Spotify mají nižší prioritu.

### Efektový modul

Zpracovávat zvuk v samostatném modulu nezávislém na přehrávači, frontě i formátu zdrojového souboru. Prvním zdrojem bude MP3 přehrávač. Stejné algoritmy a parametry zpřístupnit přes společné rozhraní pro pozdější připojení TTS, ambientních zvuků nebo dalších zdrojů podle potřeby. Efekty půjde zapínat a nastavovat pro každý připojený zdroj zvlášť. Úpravy probíhají při přehrávání a původní soubory se nepřepisují.

- **Ambient mode.** Přimíchat volitelnou vrstvu šumu, deště nebo jiného zvukového pozadí s vlastní hlasitostí.
- **Bilateral mode.** Plynule přelévat zvuk mezi levým a pravým uchem. Umožnit nastavit rychlost a intenzitu efektu a zachovat původní stereo bez sloučení kanálů do mona.
- **Focus mode.** Jemně tlumit rušivé frekvence nebo dynamické špičky. Podle konkrétní nahrávky zmírnit výrazné výšky nebo vokály. Míra potlačení vokálů závisí na mixu skladby.

### Místní MP3 přehrávač

- **Adresáře.** V popupu umožnit vybrat adresář v rámci nastaveného základního adresáře, včetně samotného základního adresáře. Do seznamu přehrávaných souborů zahrnout MP3 z vybraného adresáře a všech jeho podadresářů, bez omezení hloubky.
- **Efekty.** V popupu nabídnout volby **Bez efektu**, **Ambient**, **Bilateral** a **Focus**. Současně může být aktivní nejvýše jeden efekt. Zobrazit nastavení podle výběru: u Ambientu intenzitu příměsi a výběr z několika připravených zvukových pozadí, například deště nebo šumu, u Bilateralu intenzitu a rychlost přelévání a u Focusu intenzitu potlačení. Při volbě Bez efektu nastavení efektu skrýt.
- **Hlasové a textové povely.** Umožnit spuštění a ovládání přehrávání z rozhovoru. Přehrávač propojit se stávající [analýzou rytmu a tancem](docs/music-and-dance.cs.md), aby šly přehrávání a tanec ovládat nezávisle.
- **Nastavení.** Přidat hlavní sekci **Přehrávání hudby**, zatím s jedinou položkou pro nastavení základního adresáře hudby.
- **Ovládání v popupu.** Umožnit spustit skladbu, pozastavit ji a pokračovat nebo ji tlačítkem Stop zastavit a vrátit na začátek. Přidat předchozí a další skladbu a posuvník pozice s uplynulým časem a celkovou délkou skladby. Hlasitost hudby měnit samostatným posuvníkem a nabídnout ztlumení s návratem na předchozí úroveň. Pro tlačítka využít stávající sadu ikon Phosphor se srozumitelnými přístupnými názvy.
- **Řazení a výběr skladeb.** V popupu nabídnout volbu kritéria a směru řazení a přepínač náhodného přehrávání. Zobrazit frontu s označením právě hrané skladby a umožnit spustit jinou skladbu přímo ze seznamu. Počítat také s vyhledáváním podle názvu nebo interpreta a správou fronty. Jako volitelné rozšíření přidat opakování aktuální skladby nebo celé fronty.
- **Údaje o přehrávání.** Zobrazit název vybraného adresáře a název přehrávaného souboru. Podle dostupných metadat zobrazit také název skladby, interpreta, album a rok vydání.

### Další zdroje hudby

- **SoundCloud.** Pro občasné použití začít otevřením uloženého odkazu na skladbu nebo playlist.
- **Spotify.** Využít obecné ovládání mediální relace ve Windows, pokud ji aplikace poskytuje. Přímá integrace Spotify API se neplánuje. Tanec může využít stávající zachytávání zvuku přes WASAPI.
- **YouTube Music.** Jako první z externích zdrojů přidat otevírání uložených playlistů v přihlášeném prohlížeči. Ověřit, kdy lze spustit přehrávání a které povely (pauza, pokračování, další skladba) zpřístupňuje prohlížeč přes mediální relaci ve Windows.

## 💡 Jarvis: další rozvoj holografického zobrazení

Záměr potvrzený uživatelem 20. listopadu 2026.

Dále jej postupně rozšiřovat a dolaďovat podle zkušeností z používání a domluvy s uživatelem, zejména jeho vizuální podobu, reakce na zvuk a interakce. Konkrétní nové funkce, jejich rozsah a prioritu určit průběžně; současný zápis nestanovuje pevný seznam rozšíření. Při rozvoji zachovat přehlednost, možnost přepínat mezi režimy Jarvis a Avatar a ověřovat výkon při běžném hlasovém provozu.

Navrhnout další vrstvy Země pro zajímavá místa, města mimo současný výběr hlavních měst a nadmořské výšky. Zohlednit přehlednost, zdroje dat a výkon. Současné vrstvy popisuje [dokumentace Jarvise](docs/avatar.cs.md#režim-zobrazení-jarvis).

Námět uživatele z 20. listopadu 2026: při povelu k tanci podle hudby u Jarvise zapnout hudební vizualizaci jeho vln. Vlnění řídit skutečnou amplitudou a frekvenčním spektrem snímané hudby; hlasitost ovlivní velikost vln a frekvenční složky jejich tvar. Využít hudební vstup aplikace, aby vizualizace fungovala také při snímání systémového zvuku, nejen mikrofonu. Zatím pouze zaznamenat do budoucích úkolů, neimplementovat. Další náměty z této diskuse, například vlastní úklonu hologramu, do seznamu nepřidávat.

Další náměty pro Jarvise jsou v místních poznámkách `.local/jarvis-inspirace.md`.

## 💡 Kamera: přítomnost, pozdravy a rozbor obrazu

Náměty potvrzené uživatelem 13. listopadu 2026. Uživatel má EMEET PIXY Dual-Camera PTZ 4K Webcam.

- Přítomnost později využít k vhodnému načasování běžných připomínek a vlastní iniciativy Miky. Pravidla pro časově důležité připomínky řešit zvlášť; umožnit nastavit, zda Mika smí sama oslovovat.
- Případně doplnit krátké video. Před návrhem ověřit podporu zvolené služby nebo modelu, limity a případný výběr snímků.
- Prozkoumat dostupnost rozhraní pro PTZ, stav sledování a polohu člověka; nepředpokládat přístup k interním detekcím ani dva samostatné obrazové vstupy jen podle označení Dual-Camera.
- Při případném sledování uživatele očima a hlavou avatara zohlednit natočení PTZ kamery.

## 💡 Malý základ aplikace a volitelné hlasové komponenty

- **Přesné nároky volitelných komponent.** Čistými instalacemi zpřesnit odhady stažení, výsledné instalace a dočasného volného místa v `data/components.json`, včetně pomocných prostředí, zdrojů a cache. Rozlišovat velikost souborů, obsazené místo a pevné odkazy sdílené i mezi různými složkami. Staré orientační součty XTTS/CosyVoice nepovažovat za ověřené velikosti současných instalačních balíčků. CPU/GPU varianty, kompatibilní sdílení závislostí a případné zmenšení prostředí ověřit samostatně; volitelné stažení samo nezmenší instalaci se všemi zapnutými funkcemi.
- **Úklid zdrojů CosyVoice.** Spravované modely a instalační cache už lze odstranit samostatně. Případné mazání pomocných zdrojů CosyVoice navrhnout s kontrolou, zda je nepoužívají jiné funkce. Zachovat vlastní cesty, sdílená prostředí, uživatelské zvuky a nastavení.
- **CosyVoice pro běžné TTS.** Oddělit převod uploadovaných zvukových šablon od rozšíření pro plné TTS a prověřit využití již staženého [CosyVoice2-0.5B](https://huggingface.co/FunAudioLLM/CosyVoice2-0.5B). Čeština není deklarovaným podporovaným jazykem; před její nabídkou ověřit výslovnost, spolehlivost, kvalitu a latenci. Instalace obou enginů sama nezaručuje nejlepší kvalitu pro každý hlas či jazyk.
- **Samostatná distribuce a čistý počítač.** Dokončit sestavení včetně vlastního Python runtime a desktopového obalu, ověřit jeho skutečnou velikost a první instalaci, aktualizaci a odinstalaci na čistém počítači. Nepřibalovat pracovní zálohy, testovací data ani osobní prostředky. Licence a podmínky distribuce řešit podle souvisejícího úkolu „Distribuovatelná Windows aplikace a postavička na ploše“.

## 💡 Místní model OpenEuroLLM pro češtinu

Námět z 9. prosince 2026. Cílem je český rozhovor s krátkou odezvou na současném počítači
s 16 GB RAM. Větší zkoušené modely odpovídaly příliš pomalu a menší chybovaly v češtině.
OpenEuroLLM zahrnuje češtinu do předtrénování i do některých variant laděných na instrukce.
Pokud projekt vydá menší konverzační model, prověřit, zda si zachová použitelnou češtinu
při nižších nárocích na paměť a kratší odezvě. [Modelová karta Prelude](https://huggingface.co/openeurollm/prelude-base)

Až bude pro Ollamu dostupná vhodná kvantizovaná konverzační varianta, porovnat ji s dosavadními
modely při stejném kontextu 4 096 tokenů. Jako referenci zkusit Prelude 9B laděný na instrukce
v `Q4_K_M`, pokud bude k dispozici funkční chatová šablona. Změřit čas do první odpovědi a špičku
RAM a VRAM při souběhu s přepisem a syntézou řeči. Ověřit, kolik RAM zbývá pro programy spouštěné
Mikou. V českých úlohách sledovat přirozenost, gramatický rod a zachování proměnných v hláškách.
[Diagnostika místních modelů](docs/experiments.cs.md#experiment-místní-llm-pro-hlášky-a-rozhovor) ·
[Varianty laděné na instrukce](https://huggingface.co/openeurollm/Prelude-9B-EU-Synthetic-SFT)

## 💡 Mobilní aplikace

Náměty k mobilní aplikaci jsou v místních poznámkách `.local/mobile-app.md`.

## 💡 Ovládání prohlížeče a aplikací ve Windows

Místní backend může zpřístupnit stejné akce webové i desktopové Mice. Začít s omezenou sadou
akcí nad vybranou kartou, aplikací nebo dokumentem a vyžádat potvrzení před odesláním formuláře,
publikováním, nákupem nebo přepsáním existujícího souboru.

- **Adobe Photoshop CS6.** Prověřit napojení přes COM ve Windows nebo ExtendScript na konkrétní
  instalaci. Začít čtením aktivního dokumentu, přepnutím viditelnosti vrstvy a exportem kopie do PNG.
  [Příručka Photoshopu CS6](https://help.adobe.com/archive/en/photoshop/cs6/photoshop_reference.pdf)
- **Chrome a Edge.** Rozšíření má číst prvky uživatelem povolené karty a ovládat odkazy, tlačítka
  a formuláře. Pro samostatný prohlížeč řízený Mikou zvážit Playwright s vlastním profilem.
  [Oprávnění k aktivní kartě](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) ·
  [Playwright](https://playwright.dev/docs/browsers)
- **LibreOffice Writer.** Přes UNO pracovat s otevřeným dokumentem, například načíst a upravit
  označený text, použít styly nebo exportovat do PDF.
  [Rozhraní Writeru](https://api.libreoffice.org/docs/idl/ref/servicecom_1_1sun_1_1star_1_1text_1_1TextDocument.html)
- **Ostatní aplikace ve Windows.** Přidat spouštění vybraných programů. Pro prvky oken využít
  Windows UI Automation, kde je aplikace poskytuje. U prvků dostupných pouze obrazově zvážit
  snímek okna a ovládání myší či klávesnicí s kontrolou cílového okna.
  [Windows UI Automation](https://learn.microsoft.com/en-us/windows/win32/winauto/entry-uiauto-win32)

## 💡 Přepínatelné profily asistentů: námět k domyšlení

Námět uživatele z 20. listopadu 2026; nyní pouze zaznamenat k pozdějšímu domyšlení, neimplementovat. Umožnit přepínání mezi samostatnými osobnostmi: například Jarvis jako mužský technický expert s pamětí řešených technických věcí a Mika jako ženská zábavná asistentka pro odlehčené rozhovory.

- **Identita a chování:** každý profil má vlastní jméno, pohlaví, osobnost, roli a styl komunikace.
- **Nastavení:** s profilem přepínat vlastní nastavení LLM včetně instrukcí a parametrů, hlas a nastavení avatara i další související volby. Profil je širší pojem než samotný výběr avatara.
- **Paměť a historie:** navrhnout oddělení kontextu, historie a dlouhodobé paměti jednotlivých profilů, aby Jarvis navazoval na technická témata a Mika na své rozhovory. Případné sdílené informace a pravidla jejich předávání teprve domyslet.
- **Přepínání a uložení:** domyslet jednoduché ovládání, chování při přepnutí během rozhovoru a rozsah společných oproti profilovým nastavením. Upravitelná data profilů držet mimo aplikační kód; navázat na `.local/config.json` a `config.defaults.json` se zachováním uživatelských úprav a explicitně prázdných hodnot.
- **Sady hlášek:** dohoda z 21. listopadu 2026: profil odkazuje na samostatně uloženou sadu originálů a připravených jazykových a rodových variant. Různé osobnosti mohou mít jiné formulace i tón. Umožnit společný základ s vlastními odlišnostmi; běžná úprava jednoho profilu nesmí nechtěně změnit druhý. Přepnutí profilu pouze vybere uloženou odpovídající variantu, bez automatického převodu či stahování; chybějící varianty označí jako nesoulad. Nabídnout ruční přípravu pro všechny existující profily během jednoho načtení modelu. Rozsah společného či profilového nastavení jazyka a údajů uživatele zůstává k domyšlení.

## 💡 Rozšíření relevantní dlouhodobé paměti

Automatické návrhy pro dlouhodobou paměť zůstávají odložené; nejprve navrhnout pravidla souhlasu a řešení rozporů.

- Vyhodnotit sémantické vyhledávání, synonyma a případné embeddingy pro lepší výběr relevantních údajů z paměti.
- Navrhnout případné automatické návrhy pro paměť, pravidla souhlasu a řešení rozporů; nyní se ukládá pouze výslovně.
- Při rozšíření dál rozlišovat původní zprávy, souhrny a odvozené informace, jejich zdroj a stáří.
- Paměť Miky budovat z jejích vlastních rozhovorů a výslovně převzatých údajů; historii běžného ChatGPT nepoužívat jako společnou historii ani jako automatický zdroj témat. Uživatel s oběma asistenty komunikuje jinak a o jiných věcech.

## 💡 Rozšíření spontánních průpovídek

- Volitelně doplnit občasné generování nových variant přes LLM.
- Případně rozšířit pohybový doprovod o pohupování nebo taneční prvky.
- Pro skutečně hudební pobrukování zvážit samostatné krátké zvukové prostředky postavy; nezavádět trvalé ukládání generovaných odpovědí ani audiohistorii.
- Případné faktické hlášky podmínit odpovídajícím zdrojem dat. Pro hlášky o počasí využít údaje panelu Dnes, pokud jsou dostupné pro aktuálně používanou polohu.

## 💡 Rozšíření tance podle živé hudby

Hotové funkce, jednotlivé pohyby a rozhodnutí o tanci na místě popisuje [Hotové funkce a pohyby při tanci](docs/music-and-dance.cs.md#hotové-funkce-a-pohyby-při-tanci). Zde zůstává pouze další práce:

- Zlepšit spolehlivost sledování rytmu, zejména husté synkopy a nejednoznačnost polovičního/dvojnásobného tempa.
- Kroky a zvedání celých nohou zvažovat pouze jako samostatnou komplexnější animaci mimo běžný tanec na místě.
- Doplnit nastavitelný časový posun synchronizace pohybu se slyšenou hudbou, včetně Bluetooth sluchátek.
- Doplnit zjišťování prvního beatu uvnitř nahraného tanečního klipu; první autorský beat se zatím předpokládá v čase nula.
- Zlepšit pokrytí nepravidelných klipů v experimentálním odhadu BPM z pohybu; slabé návrhy nejsou potvrzené BPM.
- Implementovat nativní zachytávání pro Linux přes monitory [PulseAudio](https://wiki.freedesktop.org/Software/PulseAudio/) nebo [PipeWire](https://pipewire.org/); registr poskytovatelů je připravený, funkční linuxový zdroj zatím není.

## 💡 Samostatné zahájení rozhovoru podle kontextu

Potvrzený plán z dohody s uživatelem 7. listopadu 2026; implementovat v budoucnu, nikoli v rámci tohoto zápisu.

- Umožnit Mice občas samostatně zahájit běžný rozhovor, nejen připomínat úkoly: navázat na dřívější téma, zeptat se na výsledek, nabídnout zajímavost nebo hravou otázku podle zájmů uživatele.
- Využívat relevantní historii, dostupnou paměť a skutečně známé události; nepředstírat znalost okolí, činnosti uživatele nebo obsahu hudby bez příslušného zdroje.
- Oddělit rozhodování aplikace o vhodné chvíli od návrhu promluvy modelem; model smí zvolit i mlčení. Nevolat LLM nepřetržitě a nespouštět promluvu povinně při každém uplynutí intervalu.
- Zohlednit nedávno použitá témata, aby se neopakovala. Při nezájmu či chybějící odpovědi uživatele nepokračovat v pobízení a nevyžadovat pozornost.
- Nabídnout nastavitelnou míru iniciativy, četnost, klidové hodiny a snadné dočasné i trvalé vypnutí, včetně hlasového povelu typu „Miko, teď mě neruš“.
- Koordinovat iniciativu s nasloucháním, hlasovým i textovým rozhovorem, TTS a animacemi; nemluvit přes uživatele ani probíhající odpověď. Návrh musí fungovat v Mice bez závislosti na plánovaných úlohách přímo v ChatGPT.

## 💡 Sdílení obrazovky pro dotazy na obraz

- **Desktop.** Prověřit výběr okna nebo monitoru přes Electron `desktopCapturer`.
  [Dokumentace Electronu](https://www.electronjs.org/docs/latest/api/desktop-capturer)
- **Snímek k dotazu.** Nabídnout náhled a zastavení sdílení. V první verzi předat jeden aktuální
  snímek při dotazu přes stávající podporu obrázkových příloh. Zobrazit, zda snímek zpracuje místní
  model s podporou obrazu, nebo online poskytovatel.
- **Web.** Použít `getDisplayMedia()` s výběrem karty, okna nebo monitoru, který uživatel potvrdí
  při každém novém sdílení. [Specifikace Screen Capture](https://www.w3.org/TR/screen-capture/)

## 💡 Synchronizace s daty z hodinek

Preferovanou cestou je vlastní mobilní aplikace. Podrobnosti jsou v místních poznámkách `.local/mobile-app.md`.

## 💡 Uchování diktátů mezi otevřeními pracovního okna

Navazující rozšíření původního záměru z 20. listopadu 2026.

- Navrhnout dobu uchování a výslovné odstranění uloženého textu.
- Zachovat poslední diktát i po zavření pracovního okna a nabídnout pokračování nebo nový diktát.

## 💡 Vývojové úlohy s kontextem editoru VS Code

- Doplnit kontext aktivního souboru, označeného kódu nebo chyby přes API rozšíření VS Code.
  Zohlednit neuložené úpravy a výběr správného okna.
  [API VS Code](https://code.visualstudio.com/api/references/vscode-api)
- Prověřit návaznost na relaci přímo v panelu rozšíření VS Code, včetně otevření rozdílů
  konkrétní úlohy a předvyplnění zadání v panelu zvoleného agenta.
  [Claude Code ve VS Code](https://code.claude.com/docs/en/vs-code)

## 💡 Znalostní bubliny

- **Poznámky a vazby.** Navrhnout samostatné bubliny pro poznámky Markdown s vazbami mezi hesly.
  Doplnit cílené hledání a čtení jednotlivých poznámek.
- **Skládané panely.** Navrhnout datový formát pro přehledy sestavené z podporovaných prvků,
  například ze seznamu zdrojů, kroků a typovaných akcí.

## 💡 Živý obraz: kompozice, kamera a video

- Doplnit režim živého obrazu se zamknutou kamerou: zablokovat otáčení, zoom, posun i automatické změny záběru; zachovat řeč, mimiku, gesta a případné dvojklikové interakce.
- U živého obrazu zachovat společný poměr stran a kompozici pozadí, postavy i rámu při změně velikosti okna. Záběr navrhnout podle dosahu animací; případné ořezávání rukou rámem má být vědomé rozhodnutí.
- Jako další volitelné vylepšení umožnit nahrát video na pozadí vedle současných obrázků; námět zaznamenaný 15. listopadu 2026, implementaci odložit. Pro první verzi zvážit krátká videa v podporovaných formátech (například MP4/WebM), přehrávaná automaticky ve smyčce bez zvuku, s animovanou Mikou před videem a volitelným statickým rámem. Zachovat výběr obrázkových pozadí a společnou kompozici při změně velikosti okna. Rozšířit knihovnu, kontrolu uploadu, ukládání a zálohy; navrhnout velikostní limity a poskytování videa po částech bez načítání celého souboru do paměti. Ošetřit nepodporované video, chyby přehrávání a pozastavení mimo viditelné zobrazení; ověřit dopad na výkon a velikost záloh. Automatický převod a kompresi libovolných formátů posoudit samostatně. Jde o možnost živého obrazu v aplikaci, nikoli o změnu preferovaného směru postavičky na ploše.

## ✔️ Denní přehled a připomínky úkolů Google

- [Denní přehled](docs/calendar-and-weather.cs.md#denní-přehled) čte vybrané části při prvním zaznamenání přítomnosti kamerou nebo na vyžádání.
- [Google Tasks](docs/calendar-and-weather.cs.md#google-kalendář-a-úkoly-přes-google-personal-mode) jsou dostupné v levém panelu, v nastavení a na vyžádání. Úkoly na dnešek a po termínu lze připomínat ve zvolený čas.

## ✔️ Hlasové zadávání vývojových úloh v projektech VS Code

Mika přijímá zadání hlasem i textem a spouští zvoleného agenta nad vybranou složkou projektu.
Panel zobrazuje průběh, schválení, výstupy příkazů, hlášené změny a umožňuje zastavení. Projekt
a změněné soubory se dají otevřít ve VS Code. Codex používá App Server, Claude Code a GitHub
Copilot používají ACP. Přímý hlasový povel obchází konverzační model Miky. Volný pokyn může přes
místní nástroj modelu vložit původní přepis do konceptu. Fráze a odpovědi mají vlastní reakce na
události. [Použití](docs/development-tasks.cs.md#hlasové-zadávání-vývojových-úloh-v-projektech-vs-code)

## ❌ 3D prostředí avatara

Námět zaznamenaný 10. listopadu 2026; odloženo k budoucímu návrhu, nyní neimplementovat.

Rozpracováno po diskusi s uživatelem 10. listopadu 2026. Uvažované jsou dva typy 3D prostředí; konkrétní vzhled, rozsah a pořadí implementace zůstávají na později.

- **Venkovní prostředí:** skybox (šest textur krychle) nebo 360° panorama doplněné skutečnou velkou podlahou či terénem, který přijímá stín postavy. Samotné panorama není prostorový povrch a při posunu kamery neposkytuje paralaxu blízkých objektů; není preferované jako jediné prostředí.
- Přechod mezi terénem a panoramatem skrýt dostatečnou velikostí terénu, sladěním barev a horizontu, mlhou nebo vzdálenými kopci a vegetací. Omezit kameru tak, aby nebyly vidět okraje, pohled pod terén ani jiné rušivé přechody.
- **Vnitřní prostředí:** skutečná větší místnost, například box se stěnami viditelnými zevnitř, podlahou, stropem a objekty uvnitř. Jednotlivé povrchy mohou mít samostatnou geometrii a materiály. Vyhradit kolem Miky dostatečně velkou volnou plochu pro ruce, předklony, tanec a další animace, aby neprocházela vybavením.
- Samotná geometrie místnosti nezajišťuje kolize. Automatické zabránění průchodu postavy objekty by bylo samostatné rozšíření; při prvním návrhu počítat s bezpečným rozmístěním vybavení podle rozsahu animací a s omezením kamery proti průchodu stěnami a podlahou.
- Prostředí lze vytvořit přímo v [Three.js](https://threejs.org/) nebo připravit v [Blenderu](https://github.com/blender/blender) a exportovat jako glTF/GLB; scénu načítat samostatně od VRM avatara. Při exportu ověřit podporované materiály, převod procedurálních materiálů do textur a omezení přenosu světel a World prostředí; nelze předpokládat shodný vzhled s renderem Blenderu.
- Oddělit viditelné pozadí od osvětlení a odrazů. Pro každé prostředí navrhnout odpovídající kameru, světla a prostor pro animace; v místnosti zvážit pevná světla místo současného směru světla sledujícího kameru a ověřit sladění s MToon materiály postavy.
- Zachovat možnost současného jednoduchého zobrazení, případně jednobarevného či přechodového pozadí. Posoudit čitelnost chatu, portrétní i celotělový záběr, stín pod nohama, velikost prostředků a dopad na výkon.
- Volbu prostředí a upravitelné parametry ukládat do `.local/config.json` s distribučními výchozími hodnotami v `config.defaults.json`; zachovat uživatelské úpravy a explicitní prázdné hodnoty. Obrázky, textury, modely a katalog prostředí vést odděleně od aplikačního kódu, aby změny obsahu nevyžadovaly jeho úpravu.

## ❌ Další poskytovatelé pro místní LLM

Vedle [Ollamy](https://github.com/ollama/ollama) nabídnout v **Nastavení → AI model a chat (LLM)** další možnosti místního běhu:

- **llama.cpp** přes místní HTTP server `llama-server`. [Dokumentace serveru](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md).
- **LM Studio** přes jeho místní API server. [Dokumentace serveru](https://lmstudio.ai/docs/developer/core/server).

Prověřit společné napojení přes rozhraní kompatibilní s OpenAI pro seznam modelů a streamovaný
chat. Ověřit přerušení odpovědi a podle schopností konkrétního modelu zpřístupnit nástroje,
například webové vyhledávání a místní povely. Výchozím cílem má být místní adresa a běh bez
dalšího předplatného.

## ❌ Další poskytovatelé pro online LLM

Vedle ChatGPT nejprve prověřit přímé napojení dvou poskytovatelů v **Nastavení → AI model
a chat (LLM)**.

- **Gemini** jako alternativní model pro rozhovor v češtině. Porovnat kvalitu českých odpovědí
  a vyzkoušet vestavěné vyhledávání přes Google Search včetně zdrojů v odpovědi.
  [Dokumentace Gemini API](https://aistudio.google.com/docs/google-search).
- **Groq** pro rychlé cloudové zpracování, zkoušení větších modelů a volání nástrojů. U modelů,
  které to umožňují, prověřit také vestavěné webové vyhledávání.
  [Dokumentace nástrojů Groq](https://console.groq.com/docs/tool-use/overview).
- **OpenRouter** přidat později jako společnou bránu k dalším modelům různých poskytovatelů.
  [Dokumentace OpenRouteru](https://openrouter.ai/docs/quickstart).

Před napojením ověřit dostupnost vybraných modelů a vyhledávání v bezplatných tarifech nebo
v rámci již používaných účtů a předplatných.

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

Námět z 6. listopadu 2026; po dohodě s uživatelem odloženo, nyní neimplementovat.

- Zvážit samostatnou délku náběhu a návratu pro každou animaci; u statických póz také délku výdrže.
- Rozlišit prolínání uvnitř časové osy klipu od samostatného přechodu do počáteční pózy před přehráním celého klipu a návratu po jeho konci.
- Zachovat současné individuální přechody vestavěných gest a automatické vyhlazování přerušení, dokud se nenavrhne společné ovládání.
- Delší prolínání uvnitř klipu může potlačit začátek či konec pohybu; ošetřit krátké klipy a srozumitelně vysvětlit dopad nastavení na celkovou délku.
- Samotná interpolace neřeší kolize končetin ani kontakt chodidel s podlahou; složitější přechody a mezistavy lze připravit v Blenderu.

## ❌ Ovládání gesty před kamerou

Zajímavý námět, zavržený uživatelem 17. listopadu 2026; neimplementovat. Původní návrh zahrnoval zamávání pro oslovení Miky a zvednutou dlaň pro zastavení čtení. Uživatel při běžném rozhovoru gestikuluje a ovládání gesty raději vypíná; riziko nechtěného spouštění převažuje nad přínosem. Toto rozhodnutí se týká ovládání Miky gesty zachycenými kamerou, nikoli animovaných gest avatara, detekce přítomnosti nebo výslovného pořízení fotografie. Vestavěné ovládání gesty kamery PIXY je samostatná funkce kamery.

## ❌ Podpora MMD vedle VRM

Podpora formátů [MikuMikuDance (MMD)](https://sites.google.com/view/vpvp/) není nyní plánovaná ani podmínkou dalšího rozvoje; případnou integraci posoudit samostatně.

- Před případným doplněním MMD modelů a animací ověřit vhodný runtime a integraci se současným Three.js přehrávačem.
- Navrhnout a ověřit přenos kostry, IK, proporcí, mimiky a fyziky; nepředpokládat přímou zaměnitelnost s VRM/VRMA ani kompatibilitu všech modelů.
- Samostatně posoudit přínos a náročnost pro další rozvoj; podporu MMD nepovažovat za řešení generování tance podle libovolné živé hudby.

## ❌ Samostatný jazyk hlasového výstupu: zážitek jako film s titulky

Námět z 6. listopadu 2026; po dohodě s uživatelem odloženo, nyní neimplementovat.

- Umožnit mluvit česky a dostávat české textové odpovědi LLM, ale poslouchat jejich anglický překlad; cílem je pocit jako při sledování filmu v cizím jazyce s českými titulky.
- Přidat samostatný jazyk hlasového výstupu, výchozí podle jazyka komunikace, a vybírat hlasy i knihovnu hlasů podle něj; zachovat nezávislé nastavení STT.
- Před TTS přeložit odpověď do zvoleného jazyka hlasového výstupu. Samotný výběr cizojazyčného hlasu text nepřeloží; český originál ponechat v chatu a historii.
- Vyřešit překlad při postupném předčítání, pořadí úseků, přerušení a opakované přehrání; posoudit prodlevu a zachování významu při překladu po větách.
- Případné časování či zvýrazňování českého textu podle cizojazyčného audia navrhnout později; překlad může změnit délku a členění vět.
- Zachovat rozhodnutí neukládat audio trvale; při opakovaném přehrání respektovat aktuální jazyk a hlas.

## ❌ SearXNG jako další poskytovatel webového vyhledávání

Přidat [SearXNG](https://github.com/searxng/searxng) do stávajícího výběru v **Nastavení → AI model a chat (LLM) → Webové
vyhledávání**. Po výběru nabídnout pole pro adresu vlastní instance s povoleným JSON API.
Instance může běžet na stejném počítači nebo v domácí síti bez otevření portu do internetu.

Dotazy vést přes `/search` s výstupem `format=json` a využít stávající nástroj `web_search`,
zobrazení zdrojů a hlášení chyb. Bude možné zvolit jednoho poskytovatele pro místní model.
[Dokumentace JSON API SearXNG](https://docs.searxng.org/dev/search_api.html).

## ❌ Třetí lokální hlasový model vedle Piperu a XTTS

Obecný výběr dalšího modelu vedle [Piperu](https://github.com/OHF-Voice/piper1-gpl) a [XTTS-v2](https://huggingface.co/coqui/XTTS-v2) zůstává odložený. Konkrétní prověření již nainstalovaného [CosyVoice](https://github.com/QwenAudio/CosyVoice) a jeho volitelná distribuce jsou nově evidovány v sekci „Malý základ aplikace a volitelné hlasové komponenty“; nejde o potvrzení jeho použitelnosti pro české TTS.

Námět z 9. listopadu 2026 zůstává odložený. Od 9. prosince 2026 je preferovaným kandidátem pro pozdější test [OmniVoice GGUF ve VoiceStudiu](https://github.com/debpalash/VoiceStudio/blob/main/docs/engines/omnivoice-gguf.md). Cílem je vícejazyčný lokální TTS s použitelnými českými hlasy, malým nárokem na VRAM a krátkou odezvou pro rozhovor. Syntéza má běžet na RTX 3070 s 8 GB přes Vulkan. Pro současný provoz slouží [ElevenLabs](https://elevenlabs.io/).

Zdroje kandidáta jsou [OmniVoice](https://github.com/k2-fsa/OmniVoice), [váhy OmniVoice GGUF](https://huggingface.co/Serveurperso/OmniVoice-GGUF) a [repozitář VoiceStudia](https://github.com/debpalash/VoiceStudio).

- Jako první vyzkoušet `Q4_K_M`. Pokud hlas nebo výslovnost nevyhoví, porovnat `Q8_0` na stejných českých i cizojazyčných ukázkách.
- Měřit skutečnou špičku VRAM, čas do prvního zvuku po načtení i při opakovaných odpovědích a celkovou rychlost při souběhu s Whisperem a avatarem. Porovnat načítání modelu pro každý požadavek s režimem, který drží model v paměti mezi požadavky.
- Podle poslechu a měření zvážit připojení VoiceStudia jako volitelné lokální služby TTS pro Miku.

Z dříve zvažovaných možností [Chatterbox](https://github.com/resemble-ai/chatterbox) vyžaduje ověření konkrétní české varianty a její vícejazyčnosti. [Pocket TTS Czech](https://huggingface.co/vvolhejn/pocket-tts-czech) pokrývá pouze češtinu. [Supertonic 3](https://github.com/supertone-oss-archive/supertonic) běží ve VoiceStudiu na CPU a jeho původní projekt je archivovaný.

## ❌ Vnímání oken a ikon na ploše: námět k pozdějšímu návratu

Námět zaznamenaný s uživatelem 19. listopadu 2026; nyní pouze uchovat jako myšlenku, neimplementovat. Není zavržený, ale uživatel dává přednost reálnému používání a doladění GUI, ovládání a celého nastavení před dalším rozšiřováním aplikace.

- Později prověřit místní mapu poloh a rozměrů ostatních oken, aktivního okna a ikon na ploše; zohlednit překrytí, minimalizaci, více monitorů a různá DPI. Samotná geometrie nevyžaduje rozbor screenshotů.
- Zvážit prostorové chování postavičky: sledování pohledu, vyhýbání se oknům a ikonám, ukázání na položku nebo usazení na hraně okna. Každé chování vyžaduje vlastní pravidla polohy a odpovídající animace; detekce sama nezajišťuje kolize ani sezení.
- Otevírání položek a přesouvání oken jako součást interakcí postavičky ponechat odložené společně s detekcí jejich polohy. Hlasové povely pro práci s programy popisuje samostatný námět [Ovládání prohlížeče a aplikací ve Windows](#-ovládání-prohlížeče-a-aplikací-ve-windows).
