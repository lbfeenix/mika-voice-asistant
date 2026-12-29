# Budoucí práce

[English](FUTURE_WORK.md) | **Čeština**

Seznam otevřených úkolů a odložených námětů. Aktualizováno 29. prosince 2026.
Hotové funkce a jejich ovládání popisuje [README.cs.md](README.cs.md).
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

- Navrhnout případné automatické vkládání hlasových projevů do běžných odpovědí včetně četnosti, časování a přerušování. Nezavádět trvalé ukládání generovaných odpovědí ani audiohistorii.
- Vyhodnotit přínos dalších vstupních formátů a komprese uložených variant; porovnat místo na disku, kvalitu a podporu přehrávání při zachování originálů a vazeb na hlas.

## 💡 Distribuovatelná Windows aplikace a postavička na ploše

Cílem je připravit instalační balíček a aktualizace pro další uživatele.

- Ověřit nároky [Electronu](https://www.electronjs.org/) a zabalit backend včetně vlastního prostředí [Pythonu](https://www.python.org/), aby uživatel nemusel
  ručně instalovat vývojové prostředí ani spouštět server a prohlížeč.
- Navrhnout případné skrývání ovládací lišty postavičky na ploše.
- Rozlišit jednu aplikaci či instalátor od doslova jediného souboru EXE. Posoudit instalovanou i přenosnou distribuci a volitelné spuštění po přihlášení. V zabalené aplikaci prověřit životní cyklus backendu a hlasových procesů, ikonu u hodin a návrat do hlavního okna.
- Pro distribuční balíček dokončit měření stažení, celé instalace a provozních nároků včetně Python runtime a desktopového obalu. Ověřit aktualizace a zachování již stažených modelů.
- Stanovit podporované verze Windows a hardwarové profily; ověřit běh bez NVIDIA GPU, CPU variantu a případné jiné GPU backendy místo předpokládané univerzální kompatibility. Měřit RAM/VRAM, místo na disku, latenci a kvalitu, zjistit dostupné prostředky a nabídnout odpovídající modely či srozumitelné omezení funkcí. Podporu dalších operačních systémů posoudit samostatně; balení pro Windows ji samo nezajišťuje.
- Před distribucí připravit a ověřit výchozí sadu avatarů, zvukových reakcí, událostí včetně jejich přiřazení, pozadí a rámů. Nyní tuto sadu neimplementovat: zvukové reakce mají být výhradně uživatelem nahrané nebo vygenerované soubory, bez systémového smíchu, dechu, povzdechu či automaticky vytvářených skupin. Distribuční sadu vést v samostatných datových katalozích, odděleně od osobního obsahu; její instalace ani aktualizace nesmí přepsat uživatelské úpravy nebo obnovit explicitně odstraněné položky. Před zařazením každého prostředku vyřešit licence, redistribuci, úpravy a případné požadavky na uvedení autorství podle následující inventury.
- Před veřejnou distribucí provést inventuru licencí kódu, přibalených knihoven a runtime komponent, STT/TTS vah, hlasových referencí a přednastavených postav, animací, zvuků, textur a dalších prostředků. U každé položky evidovat původ, autora, konkrétní licenci, oprávnění k redistribuci a úpravám, případná komerční omezení a požadované uvedení autorství; chybějící nebo nejasná oprávnění vyřešit náhradou či vyřazením z distribučního balíčku. Soukromé použití ani možnost soubor stáhnout nejsou potvrzením práva jej přibalit.
- Připravit čistou instalaci pro jiného uživatele: oddělit aplikační soubory od zapisovatelných nastavení, modelů a historie, zachovat vlastní obsah a explicitní prázdné hodnoty při aktualizacích a nepřibalovat osobní data ani přihlášení. Ověřit instalaci, aktualizaci, odinstalaci a první spuštění na čistém počítači; před vydáním prověřit také distribuční podmínky používaného přihlašování a externích služeb.
- Gemini TTS je dočasně deaktivováno prostřednictvím distribuční předvolby `features.geminiTts` v `config.defaults.json`; implementace a uživatelská data zůstávají zachovány. [Podmínky Gemini API](https://ai.google.dev/gemini-api/terms) omezují použití na profesionální nebo podnikatelské účely a při zpřístupnění klienta uživatelům v EHP, Švýcarsku a Spojeném království vyžadují placenou službu. Současná integrace je navržena pro bezplatný režim s vlastním klíčem uživatele (BYOK). [Diskuse o lokálním klientovi s vlastním klíčem](https://discuss.ai.google.dev/t/gemini-api-terms-eea-users-and-consumers-bringing-their-own-api-key-to-a-third-party-app/203827) neobsahuje potvrzení výjimky pro tento model. Ověřit podmínky pro lokální open-source klient před opětovnou aktivací.

## 💡 Falešné rozpoznání oslovení

17. prosince 2026 byl při trvalém naslouchání automaticky odeslán neoslovený rozhovor.
Whisper Turbo s nápovědou hlasových povelů (`hotwords`) při opakovaném lokálním přepisu
doplnil oslovení „Miko“ dvakrát, zatímco přepis stejné nahrávky bez nápovědy je neobsahoval.
Upravit rozpoznávání tak, aby nápověda nemohla sama způsobit přijetí neoslovené řeči.
Ověřit zachování spolehlivého rozpoznávání skutečného oslovení a hlasových povelů.

## 💡 Google Kalendář a Úkoly: hlasová upozornění

Námět potvrzený uživatelem 15. listopadu 2026.

- Vytváření a úpravy událostí či úkolů hlasem ponechat jako další samostatně dohodnuté rozšíření.
- V distribuovatelném balíčku zajistit, aby běžící backend dál synchronizoval zdroje, když je okno
  minimalizované nebo skryté v oznamovací oblasti. Navázat na stávající hlasové přehrávání
  a [automatické doručení přes Windows](docs/calendar-and-weather.cs.md#připomínky).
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

## 💡 Hudba: uložené odkazy na skladby a playlisty

V nabídce **Otevřít** v hudebním přehrávači umožnit ukládat a otevírat odkazy na konkrétní
playlisty YouTube Music a později i na skladby nebo playlisty SoundCloudu. Odkazy otevírat
v přihlášeném prohlížeči a pro ovládání přehrávání využít dostupnou mediální relaci Windows.

## 💡 Interakce s avatarem na Questu

Quest už rozpozná pohlazení po hlavě, plácnutí do dlaně a výběr oblasti mířením.
Navázat na [ovládání v MR](docs/avatar.cs.md#ovládání-v-mr). V reakcích na události
umožnit přiřadit jedné reakci více dvojic **gesto a oblast těla**. Například pohlazení
po hlavě a žďuchnutí do ramene mohou spouštět různé animace i repliky. Rozlišit pomalý
pohyb po povrchu, krátké přiblížení prstu a plácnutí otevřenou dlaní. Zachovat možnost
nabídnout dlaň před plácnutím. Pro pozdější vedení končetin a úpravu pózy zvážit inverzní
kinematiku s omezením rozsahu kloubů.

## 💡 Kamera: přítomnost, pozdravy a rozbor obrazu

Náměty potvrzené uživatelem 13. listopadu 2026. Uživatel má EMEET PIXY Dual-Camera PTZ 4K Webcam.

- Přítomnost později využít k vhodnému načasování běžných připomínek a vlastní iniciativy Miky. Pravidla pro časově důležité připomínky řešit zvlášť; umožnit nastavit, zda Mika smí sama oslovovat.
- Případně doplnit krátké video. Před návrhem ověřit podporu zvolené služby nebo modelu, limity a případný výběr snímků.
- Samostatně ověřit, zda PIXY zpřístupňuje polohu sledované osoby nebo druhý obrazový vstup.
- Získat skutečné úhly motorů PIXY při vestavěném sledování i před bílou zdí. DirectShow a
  Windows Kernel Streaming vracely stejné pevné hodnoty i při viditelném pohybu kamery.
  Dotaz výrobce `CMD_GET_MOTOR_POS` s hlavičkou `09 63 01 02` na připojené kabelové PIXY
  v režimu sledování vrací pro jednotlivé osy dvoubajtové odpovědi bez úhlů. EMEET STUDIO
  přitom počítá s daty pro dva úhly. Prověřit podporu podle modelu a verze firmwaru pro
  použití vestavěného sledování. Pro fyzickou kabelovou PIXY už Mika umí řídit obě osy
  přes UVC podle polohy obličeje.
  [Tabulka příkazů EMEET HID](https://raw.githubusercontent.com/LarsArtmann/emeet-pixyd/master/tools/emhid/cmdtable.json)
- Při případném sledování uživatele očima a hlavou avatara zohlednit natočení PTZ kamery.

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

Mika na PC s Windows zůstane hlavním místem pro rozhovory, projekty, modely AI a plánování úloh.
Doprovodná aplikace pro Android umožní pokračovat v práci mimo počítač, předávat Mice vybrané
údaje z hodinek a dalších aplikací a zobrazit tančící 3D Miku i bez připojení k PC.

Nabídnout instalaci z APK. Využít stávající webové rozhraní přizpůsobené dotykovému ovládání
a funkce Androidu pro sdílení, oznámení, práci na pozadí, hudbu a Health Connect. Výběr konkrétního
vývojového prostředí zůstává otevřený. Dodržet [zaměření projektu](README.cs.md) na Windows
a Android. Linux připadá v úvahu časem. Zařízení Apple cíleně neblokovat. Vývoj ani přípravu
podpory pro ekosystém Apple neplánovat, pokud se situace zásadně nezmění.

### První prototypy

1. **Tanec podle YouTube Music.** Na Google Pixelu 7a nejdřív ověřit dostupnost rytmu při
   přehrávání na pozadí přes reproduktor a Bluetooth sluchátka. Podle výsledku vybrat
   způsob analýzy rytmu.
2. **Přenos údajů z hodinek.** Na telefonu Google Pixel 7a s hodinkami Amazfit Active
   ověřit cestu jednoho záznamu spánku přes Zepp a Health Connect až do denního přehledu Miky.
   Zkusit i situaci, kdy se PC zapne až odpoledne. Ověřit také dostupnost kroků a tréninků.
3. **Spojení s PC.** Spárovat telefon doma, navázat na stejný rozhovor přes mobilní data
   a Tailscale a po výpadku spojení doručit uloženou poznámku právě jednou.

Pixel a Amazfit jsou první zkušební sestava. Podporu funkcí zjišťovat podle dostupných rozhraní,
oprávnění a skutečně dostupných dat. Případné úpravy pro konkrétní zařízení oddělit od společné
logiky, aby aplikaci mohli používat i lidé s jinými telefony a hodinkami.

### První verze

- **Úvodní obrazovka.** Zobrazit stav spojení, nejbližší připomínku a poslední rozhovor.
  Nabídnout výrazné tlačítko mikrofonu a rychlé uložení poznámky z plochy telefonu.
- **Rozhovory a projekty.** Pokračovat ve stejném rozhovoru na PC i v telefonu. Podporovat
  psaní, hlasové otázky a čtení odpovědí do sluchátek. Umožnit přepnout výstup mezi PC
  a telefonem, zastavit čtení a zopakovat poslední odpověď.
- **Sdílet do Miky.** Přijmout odkaz, vybraný text, obrázek nebo PDF z nabídky sdílení Androidu.
  Umožnit připojit zadání, vybrat rozhovor či projekt nebo položku odložit do schránky.
  Stejně zpracovat hlasovou poznámku a fotografii pořízenou přímo v Mice.
- **Dnes.** Spojit přehled kalendáře, úkolů a počasí pro zvolené místo s připomínkami,
  výsledky naplánovaných úloh AI a povolenými souhrny z hodinek. Nabídnout hlasové přečtení.
- **Upozornění.** Připomínku odložit, označit jako hotovou nebo na ni odpovědět. Sladit
  stav přečtení a vyřízení s PC. Z výsledku úlohy AI umožnit přejít do souvisejícího rozhovoru.
- **Hodinky a avatar.** Zahrnout kroky, spánek a tréninky podle dostupnosti. Při rozhovoru
  zobrazit portrét Miky s mimikou a gesty. Jedním klepnutím spustit celoobrazovkový tanec
  podle hudby z telefonu. Rozsah podpory přehrávačů upřesnit podle prototypu.

### Připojení, párování a práce bez PC

- **Doma i na cestách.** V domácí síti se připojit přímo k PC. Pro vzdálené spojení nejdřív
  použít Tailscale. Umožnit zadat místní i vzdálenou adresu stejného PC. Mika má používat
  stejné rozhraní přes HTTPS v obou sítích. Uživatel si může zvolit jinou VPN nebo zabezpečený
  tunel, který zajistí dosažitelnost PC. Při změně poskytovatele zachovat spárování po ověření
  identity PC. Vyzkoušet přechod z domácí Wi-Fi na mobilní data během rozhovoru.
- **Párování.** Využít zkušenosti s [párováním Questu](docs/avatar.cs.md#mika-na-meta-quest-3s).
  Na PC zobrazit jednorázový QR kód s krátkou platností. Svázat telefon s konkrétním uživatelem,
  oddělit data a oprávnění jednotlivých lidí. Na PC umožnit odebrání přístupu starému telefonu
  a připojení nového ke stejnému uživateli.
- **Při výpadku spojení.** Ukázat poslední synchronizaci a čekající položky. Do šifrované
  místní fronty ukládat poznámky, přílohy a povolené souhrny z hodinek. Po obnovení spojení
  doručit i po restartu telefonu pouze dosud nepotvrzené položky. Opakované odeslání stejné
  položky nesmí vytvořit kopii. U povelů s okamžitým účinkem, například zhasnutí světla,
  rovnou oznámit nedostupnost PC a zabránit opožděnému provedení.
- **Připomínky bez PC.** Nové připomínky uložené v telefonu i dříve synchronizované připomínky
  doručit místně. Po spojení přenést i odložení a dokončení. Ověřit, že opakované připojení
  znovu nevyvolá vyřízenou připomínku. Živý rozhovor s modelem na PC, vzdálené ovládání
  a spuštění naplánovaných úloh AI vyžadují běžící a dostupnou Miku na PC.

### 3D Mika a hudba z telefonu

Výchozí scénář je poslech v **YouTube Music Premium** na telefonu. Uživatel pustí playlist,
přepne do Miky a klepne na **Tanec**. Hudbu dál přehrává původní aplikace. Telefon místně
vyhodnocuje rytmus a energii a vykresluje celou postavu. Tanec má fungovat i se sluchátky
a vypnutým PC. SoundCloud a Spotify mají nižší prioritu. Hudbu z PC a místní MP3 nabídnout
jako volitelné zdroje. Pro Quest zůstává hlavním zdrojem hudby PC.

1. Vyzkoušet [Visualizer](https://developer.android.com/reference/android/media/audiofx/Visualizer)
   a [AudioPlaybackCapture](https://developer.android.com/media/platform/av-capture).
   Přehrávání na pozadí v rámci Premium samo o sobě nezaručuje dostupnost signálu pro analýzu.
   U každé aplikace zjistit, zda Mika získá použitelný signál, jak reaguje na pauzu a změnu
   skladby a jak přesně došlapuje v rytmu, který uživatel slyší. Změřit zpoždění Bluetooth.
   Pokud signál chybí, zobrazit důvod, je-li známý. Pro hudbu v místnosti nabídnout mikrofon
   po výslovném zapnutí. Při poslechu ve sluchátkách na mikrofon automaticky nepřepínat.
2. Navázat na [společné animace](web/avatar-performance.mjs) a [tanec na Questu](web/quest-dance.mjs).
   Využít stávající model VRM, mimiku, pohyb rtů, gesta a taneční pohyby. Pro volitelný zdroj
   z PC přenášet údaje o rytmu a energii a postavu vykreslovat v telefonu.
3. V klidu ponechat pózu s občasným krátkým pohybem. Při čtení chatu se skrytou postavou,
   přepnutí do jiné aplikace nebo zamknutí telefonu zastavit vykreslování i analýzu pro tanec.

### Další náměty po první verzi

- **Dálkové ovládání.** Pozastavit hudbu na PC a přes stávající napojení Miky na Home Assistant
  ovládat povolená zařízení v domácnosti.
- **Hodinky.** Začít akcemi **Odložit**, **Hotovo** a **Přehrát v telefonu** v oznámeních.
  Podle možností systému hodinek zvážit nahrání krátké hlasové poznámky přímo ze zápěstí.
- **Kalendáře a poloha.** Využít stávající propojení s Googlem, doplnit vybrané kalendáře
  dostupné jen v telefonu a vytvoření připomínky z události. Z místa sdíleného z map vytvořit
  připomínku při příchodu, kterou telefon doručí i bez PC.
- **Reakce na události.** V nastavení Miky umožnit upravit reakce na příchod domů, připojení
  sluchátek nebo doručení záznamu spánku. Podle přítomnosti z Home Assistantu směrovat oznámení
  na telefon a po návratu nabídnout souhrn. Hlasové povely ponechat upravitelné v reakcích.

### Případná pozdější optimalizace

Měření spotřeby a výkonu odložit až na případnou optimalizaci po první verzi. Tehdy při stejném
jasu, hudbě a zvukovém výstupu porovnat tři půlhodinové běhy se statickou postavou a s tancem
při 20 a 30 snímcích za sekundu. Porovnat spotřebu navíc oproti statické postavě, zahřívání
a plynulost ke konci každého běhu. U portrétu při řeči vyzkoušet 20 snímků za sekundu.
Při poklesu výkonu zvážit nejprve snížení rozlišení 3D obrazu, poté snímkové frekvence.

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

## 💡 Rozšíření interaktivního vizuálního prostoru

- Doplnit volitelný pohled avatara a ukázání rukou na objekt. Směr gesta přizpůsobit poloze
  objektu, poloze malé Miky a záběru kamery.
- Nabídnout volitelné automatické otevření vizualizace podle tématu rozhovoru.
- Podle potřeby přidat zobrazení dokumentů, grafů, hudby, obrázků a přehledů počasí.
- Rozhodnout o dalším využití ručně ovládané astronomické scény, například pro komentovanou
  prohlídku sluneční soustavy nebo výklad o magnetickém poli Země.
- Zvážit využití jednotlivých kruhů Jarvise pro zobrazení vytížení CPU, GPU a využití paměti.
  Inspirací je [prostorové uspořádání kruhů v čase 0:21](https://www.youtube.com/watch?v=mSBn5UU6Y38&t=21s).

## 💡 Rozšíření relevantní dlouhodobé paměti

- Vyhodnotit sémantické vyhledávání, synonyma a případné embeddingy pro lepší výběr relevantních údajů z paměti.
- Automatické návrhy odložit do doby, než vzniknou pravidla souhlasu a řešení rozporů. Nyní se ukládá pouze výslovně.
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

**Hodinky → aplikace výrobce → Health Connect → mobilní Mika → Mika na PC.** Přenos začlenit
do [mobilní aplikace](#-mobilní-aplikace). U hodinek Amazfit ověřit, které údaje Zepp skutečně
zapisuje do Health Connect a jak dlouho po synchronizaci hodinek se objeví.

- **Denní přehled.** Ráno ukázat délku spánku, čas probuzení a srovnání s obvyklým týdnem.
  Přes den zobrazit kroky, vzdálenost a zbývající část vlastního cíle. U tréninků shrnout druh,
  počet a délku za den a porovnat týdny. Tep doplnit později podle dostupnosti a využití.
- **Dostupnost údajů.** U každého údaje zobrazit zdroj a čas poslední aktualizace. Rozlišit
  chybějící záznam od nulové hodnoty. U kroků a spánku využít souhrny Health Connect s prioritou
  zdrojů, aby se překrývající měření telefonu a hodinek nezapočítala dvakrát.
- **Synchronizace.** Podle možností Androidu číst změny na pozadí a doplnit je také při otevření
  aplikace. Počítat se zpožděním, dodatečnými opravami a výměnou zařízení. Pozdě doručený spánek
  přiřadit ke správnému dni a aktualizovat přehled. Pro chybějící údaje zvážit přímou integraci
  výrobce, u Amazfitu například přes Zepp OS.
- **Soukromí.** Každý uživatel zvolí, které údaje smí mobil číst a které souhrny smí poslat
  na PC. Ve výchozím stavu zpracovat souhrny místně. Pro předání údajů online modelu vyžádat
  samostatný souhlas. Při odvolání oprávnění zastavit i odesílání čekajících údajů.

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

## 💡 Znalosti: přehledy a odkazy v chatu

- **Poznámky v chatu.** Doplnit odkaz z odpovědi na konkrétní položku nalezenou při hledání
  v Paměti na vyžádání.
- **Přehledy v chatu.** Podle dotazu hledat podklady v nápovědě (README, témata v `docs/` a
  záložka Další plány) a případně v uložených pamětech. Přehled zobrazit jako běžnou odpověď
  modelu v Markdownu s odkazy na skutečně použité zdroje. Podobu tlačítek řešit, až bude jasné,
  které akce mají v přehledech smysl.

## ✔️ Interaktivní vizuální prostor Miky

Schváleno 22. prosince 2026. Všech osm etap je dokončeno. Další náměty jsou v části
[Rozšíření interaktivního vizuálního prostoru](#-rozšíření-interaktivního-vizuálního-prostoru).
Ovládání, příklady a instalaci volitelné mapy popisuje
[Interaktivní vizuální prostor](docs/avatar.cs.md#interaktivní-vizuální-prostor).
Samostatné rešerše a jejich zdroje popisuje [Last30days](docs/model-providers.cs.md#last30days-aktuální-veřejná-diskuse).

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

## ❌ Malý základ aplikace a volitelné hlasové komponenty

Další práce odložena po dohodě 14. prosince 2026. Malý základ s Piperem a samostatná správa
Whisperu a XTTS už fungují. Pro běžnou syntézu řeči se nyní používá ElevenLabs.

- Měření stažených dat, výsledné velikosti a dočasného místa při instalaci má smysl při
  konkrétních potížích s místem nebo při přípravě distribuce. Při měření zohlednit cache
  a pevné odkazy sdílené mezi složkami.

Samostatný instalační balíček a ověření na čistém počítači pokrývá úkol
[Distribuovatelná Windows aplikace a postavička na ploše](#-distribuovatelná-windows-aplikace-a-postavička-na-ploše).

## ❌ Nastavitelné délky přechodů animací a póz

Námět z 6. listopadu 2026; po dohodě s uživatelem odloženo, nyní neimplementovat.

- Zvážit samostatnou délku náběhu a návratu pro každou animaci; u statických póz také délku výdrže.
- Rozlišit prolínání uvnitř časové osy klipu od samostatného přechodu do počáteční pózy před přehráním celého klipu a návratu po jeho konci.
- Zachovat současné individuální přechody vestavěných gest a automatické vyhlazování přerušení, dokud se nenavrhne společné ovládání.
- Delší prolínání uvnitř klipu může potlačit začátek či konec pohybu; ošetřit krátké klipy a srozumitelně vysvětlit dopad nastavení na celkovou délku.
- Samotná interpolace neřeší kolize končetin ani kontakt chodidel s podlahou; složitější přechody a mezistavy lze připravit v Blenderu.

## ❌ Ovládání gesty před kamerou

Zajímavý námět, zavržený uživatelem 17. listopadu 2026; neimplementovat. Původní návrh zahrnoval zamávání pro oslovení Miky a zvednutou dlaň pro zastavení čtení. Uživatel při běžném rozhovoru gestikuluje a ovládání gesty raději vypíná; riziko nechtěného spouštění převažuje nad přínosem. Toto rozhodnutí se týká ovládání Miky gesty zachycenými kamerou, nikoli animovaných gest avatara, detekce přítomnosti nebo výslovného pořízení fotografie. Ovládání rukama ve [smíšené realitě na Questu](docs/avatar.cs.md#ovládání-v-mr) využívá sledování rukou headsetem. Vestavěné ovládání gesty kamery PIXY je samostatná funkce kamery.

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

Výběr dalšího modelu vedle [Piperu](https://github.com/OHF-Voice/piper1-gpl) a [XTTS-v2](https://huggingface.co/coqui/XTTS-v2) zůstává odložený.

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

## ❌ Živý obraz: kompozice, kamera a video

Po dohodě 14. prosince 2026 odloženo bez plánovaného termínu.

- Doplnit režim živého obrazu se zamknutou kamerou. Zámek má blokovat otáčení, zoom, posun
  a automatické změny záběru. Umožnit pozdější úpravu uloženého záběru a jeho nastavení zvlášť
  pro každé pozadí. Při zamčené kameře zachovat řeč, mimiku, gesta a případné dvojklikové
  interakce.
- Umožnit nahrát video na pozadí vedle současných obrázků. Námět byl zaznamenán 15. listopadu
  2026. Pro první verzi zvážit krátká videa v podporovaných formátech (například MP4/WebM),
  přehrávaná automaticky ve smyčce bez zvuku, s animovanou Mikou před videem a volitelným
  statickým rámem. Rozšířit knihovnu, kontrolu nahrávaných souborů, ukládání a zálohy. Navrhnout
  velikostní limity a poskytování videa po částech bez načítání celého souboru do paměti. Ošetřit
  nepodporované video, chyby přehrávání a pozastavení mimo viditelné zobrazení. Ověřit dopad
  na výkon a velikost záloh. Automatický převod a kompresi libovolných formátů posoudit
  samostatně. Námět se týká živého obrazu v aplikaci.
