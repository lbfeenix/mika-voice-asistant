# Budoucí práce

[English](FUTURE_WORK.md) | **Čeština**

Seznam zbývající implementace, ověření a odložených námětů; aktualizováno 17. listopadu 2026.
Hotové funkce a jejich ovládání popisuje [README.cs.md](README.cs.md). Poslechovou historii hlasových experimentů uchovává `data/vocal-reaction-evaluations.json`.
Sekce 💡 obsahují otevřené úkoly, sekce ❌ odložené možnosti. Zápis úkolu není zadáním k automatickému zahájení implementace.

## 💡 Google Kalendář a Úkoly: hlasová upozornění

Námět potvrzený uživatelem 15. listopadu 2026; nyní pouze evidovat, implementaci odložit.

- Připojit Google účet přes OAuth, nejprve pouze pro čtení, s výběrem kalendářů a seznamů úkolů. Využít stávající místní připomínky a hlasové přehrávání Miky; nabídnout nastavitelný předstih upozornění na události a volitelný denní přehled programu a úkolů.
- Synchronizovat změny a zrušení událostí, zohlednit opakování, celodenní události a časová pásma a hlídat duplicity. Navrhnout chování po výpadku připojení či restartu a pravidla pro zmeškaná upozornění.
- Připomínat nedokončené úkoly na dnešek a po termínu. Veřejné Tasks API nyní poskytuje datum splnění bez konkrétní hodiny; při implementaci omezení znovu ověřit a případně nabídnout vlastní čas upozornění v Mice. Vytváření a úpravy událostí či úkolů hlasem ponechat jako další samostatně dohodnuté rozšíření.
- První verze může vyžadovat spuštěný backend i otevřený frontend. Až vznikne Windows aplikace, umožnit synchronizaci a upozornění při minimalizaci, případně přes ikonu u hodin a oznámení Windows. Ověřit plánování a hlasové přehrávání při skrytém okně; samotné zabalení webu tuto funkci nezajišťuje. Upozornění při vypnutém počítači nejsou součástí návrhu.
- Přihlašovací tokeny chránit místně a umožnit odpojení účtu. Nastavení ukládat do `.local/config.json` s výchozími hodnotami v `config.defaults.json`; upravitelné texty a překlady držet mimo kód a zachovat vlastní i explicitně prázdné hodnoty.

## 💡 Kamera: přítomnost, pozdravy, gesta a rozbor obrazu

Náměty potvrzené uživatelem 13. listopadu 2026. Uživatel má EMEET PIXY Dual-Camera PTZ 4K Webcam. Nyní pouze zaznamenat; implementaci odložit, dokud se uživateli neobnoví kredit pro další práci. Potom společně vybrat úkol z FUTURE_WORK, bez automatického zahájení implementace.

- Zjišťovat přítomnost člověka u počítače a reagovat na příchod či návrat pozdravem, zamáváním nebo jinou animací. Rozlišovat krátké odskočení od delší nepřítomnosti; použít prodlevy proti falešným změnám a opakovanému zdravení. Detekce přítomnosti sama neznamená rozpoznání totožnosti.
- Přítomnost později využít k vhodnému načasování běžných připomínek a vlastní iniciativy Miky. Pravidla pro časově důležité připomínky řešit zvlášť; umožnit nastavit, zda Mika smí sama oslovovat.
- Rozpoznávat jednoduchá gesta jako doplněk hlasu, například zamávání pro oslovení nebo zvednutou dlaň pro zastavení čtení. Ověřit kolize s vestavěným gestem kamery pro přepínání sledování; její vlastní ovládání gesty automaticky neposkytuje události Mice.
- Na výslovný požadavek umožnit ukázat předmět či text do kamery, pořídit fotografii nebo krátké video a přiložit je k rozhovoru pro rozpoznání či další rozbor. Před návrhem ověřit podporu obrázků a videa ve zvolené službě/modelu, limity a případný výběr snímků z videa; neslibovat přímý rozbor videa bez ověření. Jasně zobrazit, co se pořizuje a odesílá.
- Nejprve ověřit běžný obrazový vstup PIXY ve Windows a možnosti souběžného použití s dalšími aplikacemi. Samostatně prozkoumat dostupnost rozhraní pro PTZ, stav sledování a polohu člověka; nepředpokládat přístup k interním detekcím ani dva samostatné obrazové vstupy jen podle označení Dual-Camera.
- Základní přítomnost a gesta přednostně zpracovávat místně bez ukládání videa; oddělit je od výslovného pořízení a odeslání média k rozboru. Rozlišovat stavy „člověk viditelný“, „nikdo není vidět“ a „kamera nedostupná/vypnutá“; chybějící obraz není důkazem odchodu ani nepřítomnost v záběru důkazem nepřítomnosti u počítače.
- Jako první možný celek zvážit přítomnost a pozdrav po návratu; gesta a rozbor médií navrhnout následně. Případné sledování uživatele očima a hlavou avatara vyžaduje zohlednit pohyb PTZ: člověk uprostřed sledovaného obrazu neprozrazuje směr v místnosti bez znalosti natočení kamery.
- Nastavení vést v `.local/config.json` s výchozími hodnotami v `config.defaults.json`; upravitelné pozdravy, přiřazení gest a překlady ukládat odděleně od kódu. Zachovat vlastní i explicitně prázdné hodnoty.

## 💡 Distribuovatelná Windows aplikace a postavička na ploše

Dlouhodobý směr zaznamenaný s uživatelem 12. listopadu 2026; možný výsledný cíl projektu pro další uživatele, nikoli pouze osobní instalaci. Nyní pouze evidovat, neimplementovat. Přepínání obou režimů v jedné aplikaci je technicky možné; konkrétní technologie a rozsah distribuce zůstávají k ověření a rozhodnutí.

- Nabídnout jednu aplikaci s běžným oknem pro rozhovor, nastavení a knihovny a volitelným režimem postavičky na ploše v průhledném bezrámečkovém okně. Přepínat za běhu se zachováním rozhovoru, nastavení a hlasových úloh; oba režimy mají sdílet backend a data bez spuštění druhé nezávislé instance asistenta. Animované pozadí není součástí tohoto preferovaného směru.
- Zachovat pokud možno současný webový frontend a Python backend; nejprve prověřit desktopový obal s vloženým webovým prostředím, například pywebview/WebView2, a zabalený backend. Úplný přepis není předpokladem; volba nástrojů zatím není rozhodnutá. Uživatel nemá ručně instalovat vývojové prostředí ani spouštět server a prohlížeč.
- Rozlišit jednu aplikaci či instalátor od doslova jediného souboru EXE. Posoudit instalovanou i přenosnou distribuci, start a ukončení backendu a hlasových procesů, ikonu u hodin, návrat z režimu postavičky do plného okna a volitelné spuštění po přihlášení. Pro postavičku ověřit průhlednost s 3D vykreslováním, přesouvání, více monitorů a DPI, volbu vždy navrchu a propouštění kliknutí mimo postavu.
- Hlavní překážkou je velikost STT/TTS knihoven, modelů a GPU závislostí včetně odděleného XTTS prostředí. Změřit velikost stažení, instalace i provozní nároky; navrhnout malý základ a volitelně stahované hlasové/modelové balíčky, sdílení použitelných komponent, odinstalaci nepotřebných balíčků a aktualizace bez opětovného stahování všech modelů.
- Stanovit podporované verze Windows a hardwarové profily; ověřit běh bez NVIDIA GPU, CPU variantu a případné jiné GPU backendy místo předpokládané univerzální kompatibility. Měřit RAM/VRAM, místo na disku, latenci a kvalitu, zjistit dostupné prostředky a nabídnout odpovídající modely či srozumitelné omezení funkcí. Podporu dalších operačních systémů posoudit samostatně; balení pro Windows ji samo nezajišťuje.
- Před distribucí připravit a ověřit výchozí sadu avatarů, zvukových reakcí, událostí včetně jejich přiřazení, pozadí a rámů. Nyní tuto sadu neimplementovat: zvukové reakce mají být výhradně uživatelem nahrané soubory a jejich převody, bez systémového smíchu, dechu, povzdechu či automaticky vytvářených skupin. Katalogy ve `web/assets/backgrounds/`, `web/assets/animations/` a `web/assets/sounds/` jsou napojené na knihovny a HTTP cesty k prostředkům. Zůstávají prázdné; příprava distribučního obsahu a vyřešení licencí nadále zbývá. Budoucí distribuční sadu vést v samostatných datových katalozích, odděleně od osobního obsahu; její instalace ani aktualizace nesmí přepsat uživatelské úpravy nebo obnovit explicitně odstraněné položky. Před zařazením každého prostředku vyřešit licence, redistribuci, úpravy a případné požadavky na uvedení autorství podle následující inventury.
- Před veřejnou distribucí provést inventuru licencí kódu, přibalených knihoven a runtime komponent, STT/TTS vah, hlasových referencí a přednastavených postav, animací, zvuků, textur a dalších prostředků. U každé položky evidovat původ, autora, konkrétní licenci, oprávnění k redistribuci a úpravám, případná komerční omezení a požadované uvedení autorství; chybějící nebo nejasná oprávnění vyřešit náhradou či vyřazením z distribučního balíčku. Soukromé použití ani možnost soubor stáhnout nejsou potvrzením práva jej přibalit.
- Připravit čistou instalaci pro jiného uživatele: oddělit aplikační soubory od zapisovatelných nastavení, modelů a historie, zachovat vlastní obsah a explicitní prázdné hodnoty při aktualizacích a nepřibalovat osobní data ani přihlášení. Ověřit instalaci, aktualizaci, odinstalaci a první spuštění na čistém počítači; před vydáním prověřit také distribuční podmínky používaného přihlašování a externích služeb.

## 💡 Malý základ aplikace a volitelné hlasové komponenty

Preferovaný směr potvrzený uživatelem 16. listopadu 2026 v návaznosti na distribuovatelnou Windows aplikaci. Nyní pouze evidovat; tento zápis nezahajuje implementaci ani mazání současných prostředí a modelů.

- Základ má obsahovat Piper s jedním českým hlasem a upload, správu a přehrávání zvukových projevů. Jejich generování ani převod do jiného hlasu nemají vyžadovat instalaci generátoru při pouhém přehrávání. Další hlasy Piperu nabídnout samostatně ke stažení.
- STT, XTTS a CosyVoice nabídnout jako nezávislé volitelné komponenty instalované tlačítkem v aplikaci, včetně potřebného Python prostředí, knihoven a modelových vah. Uživatel může zvolit XTTS, CosyVoice nebo oboje; základ musí fungovat i bez nich a bez STT. Po instalaci zachovat místní offline provoz hlasových funkcí.
- Oddělit CosyVoice pro převod uploadovaných zvukových šablon od rozšíření pro plné TTS. Hotové zvuky zachovat a přehrávat i po odinstalaci generátoru. Prověřit využití již staženého CosyVoice2-0.5B jako dalšího TTS: laboratorní generování z textu již existuje, běžné napojení na hlasový výstup ještě chybí. Čeština není deklarovaným podporovaným jazykem; před nabídkou českého TTS ověřit výslovnost, spolehlivost, kvalitu a latenci. Instalace obou enginů sama nezaručuje nejlepší kvalitu pro každý hlas či jazyk.
- Správa komponent má zobrazovat stav instalace, velikost stažení i výsledné instalace, potřebné volné místo, průběh, chyby a možnost opakování či odinstalace. Zachovat uživatelské zvuky a nastavení; společné modely a závislosti neodstraňovat, pokud je používá jiná funkce. Navázat na existující instalaci prostředí a stahování modelu XTTS na vyžádání a samostatný instalátor CosyVoice. Aktualizace nemají znovu stahovat nezměněné modely.
- Pracovní odhad malého základu bez STT/XTTS/CosyVoice je 300–500 MiB; jde o nepotvrzený odhad instalovaných dat, nikoli velikost instalátoru. Základ se současným GPU STT vychází přibližně na 4 GiB. Orientační volitelné celky: XTTS 8,67 GiB; CosyVoice pro převod reakcí 6,4 GiB a plné TTS dalších 2,80 GiB. Ověřit čistým sestavením včetně Python runtime a desktopového obalu; nepřibalovat pracovní zálohy, testovací data ani osobní prostředky a nepřenášet jejich velikost do odhadu základu.
- Při měření rozlišovat velikost souborů, skutečně obsazené místo a pevné odkazy: současná cache a prostředí CosyVoice sdílejí asi 5,28 GiB dat, takže odstranění samotné cache neuvolní její zdánlivou celou velikost. CPU/GPU varianty, kompatibilní sdílení závislostí a případné zmenšení prostředí ověřovat samostatně; volitelné stažení samo nezmenší instalaci se všemi zapnutými funkcemi.
- Konfiguraci komponent vést v `.local/config.json` s výchozími hodnotami v `config.defaults.json`; katalogy prostředků a překlady uchovávat mimo kód a zachovat vlastní i explicitně prázdné hodnoty. Před distribucí ověřit licence a první instalaci na čistém počítači podle souvisejícího distribučního úkolu.

## 💡 Automatická organizace nepřetržité komunikace

Zbývající část návrhu z 12. listopadu 2026; stav upřesněn 15. listopadu 2026. Následující seznam obsahuje pouze zbývající implementaci a ověření; hotové funkce a jejich ovládání popisuje [README.cs.md](README.cs.md#témata-a-hromadná-správa-zpráv). Další práci nezahajovat automaticky bez výběru úkolu s uživatelem.

- **Automatická setkání a jejich hranice.** Vytvářet časová seskupení podle neaktivity, rozloučení a opětovného oslovení, umožnit opravu či sloučení chybně rozdělených setkání. Výslovná návaznost má přednost před časovým odstupem. Hranice nesmí znamenat zapomenutí tématu; běžné používání má postupně přestat vyžadovat ruční zakládání a přepínání diskusí. Současné uložené rozhovory ještě nejsou tato automatická setkání.
- **Sjednocení pohledů.** Dokončit pohledy Právě teď, Historie, Rozhovory, Témata a Paměť nad společným proudem zpráv. Prohlížení staršího obsahu nemá měnit cíl nových zpráv; mezi pohledy se zprávy nesmějí kopírovat.
- **Navázání na konkrétní zprávu a dočasný režim.** Doplnit výslovné navázání na konkrétní starší zprávu a navrhnout samostatnou uživatelskou volbu dočasného rozhovoru bez dlouhodobé paměti; současné globální vypnutí používání vzpomínek tuto volbu nenahrazuje.
- **Hlasové a textové povely pro správu témat.** Rozšířit ověřované nástroje běžného modelového požadavku o výslovné přiřazení, odebrání a sloučení témat se stejnou prioritou jako ruční ovládání. Vyřešit jednoznačný výběr cílových zpráv a témat a doptání při nejasnosti.
- **Přesnější stav témat a původ informací.** Současný model dostává pokyn rozlišovat tvrzení uživatele, návrh asistenta, přijaté rozhodnutí a nejistý odhad, ale ukládá se jeden textový souhrn tématu. Samostatně navrhnout strukturovaná rozhodnutí a otevřené otázky, zdroje jednotlivých tvrzení, platnost, opravy a řešení rozporů. Trvalé osobní vzpomínky mají dál vznikat pouze výslovně nebo po schválení; novější výslovná oprava musí mít přednost. Zmínka o úkolu sama nezakládá připomínku.
- **Výběr kontextu a dohledání původních pasáží.** Ověřit, kdy současné místní fulltextové hledání, nedávná témata a omezené zdrojové výtahy stačí a kdy je nutné cíleně načíst delší původní pasáž. Sémantické hledání ani rozpoznávání synonym zatím nejsou implementované. Případné rozšíření nemá automaticky přidávat další lokální LLM při používání ChatGPT; podobnost sama nesmí rozhodovat o návaznosti. Při nejistotě nezařazovat trvale a doptat se jen tehdy, když nejasnost mění odpověď.
- **Ověření v reálném provozu.** Vyzkoušet třídění a souhrny se skutečným modelem v češtině i angličtině: odbočky, návraty k podobným tématům, opravy, rozpory, obnovu otevřených rozhodnutí a dohledatelnost zdrojů. Změřit skutečné čerpání využití ChatGPT a podle něj upravit výchozí dávky a limity. Dokončit vizuální a uživatelskou kontrolu rozhraní v prohlížeči. Kvalitu modelu, vzhled ani skutečnou spotřebu nelze potvrdit pouze místními automatickými testy.

## 💡 Další rozvoj a ověření hlasových reakcí

- Ověřit přirozenost, podobnost s hlasem řeči, hlasitost a případné artefakty na širší sadě mužských a ženských předloh a více hlasech. Upřednostnit originály použitelné obecně napříč hlasy; problémovou předlohu odstranit a nahradit jinou prostřednictvím uploadu. Jednotlivé ruční opravy nepovažovat za obecnou opravu převodníku.
- Zvážit pomocnou diagnostiku nově vzniklých impulsů či praskání při porovnání originálu a převodu. Případné podezřelé úseky označovat k poslechu; výrazná špička sama nedokazuje chybu a nesmí být důvodem k automatickému vyřezání nebo ztišení.
- Doplnit a poslechově ověřit mužskou předlohu povzdechu, případně delší povzdech a další užitečné typy smíchu. Dech se podle rozhodnutí uživatele dál neřeší. Melodické pobrukování posoudit jako samostatný experiment.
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

## 💡 Dohledávání a ověření starší historie

- Doladit cílené načítání delších původních pasáží mimo aktuální kontext. Vyhodnotit, kdy dostupné souhrny, místní hledání a omezené výtahy nestačí; návaznost řešit společně s organizací témat.
- Používáním vyhodnotit kvalitu souhrnů, aktualizační interval a prodlevu při dohánění rozsáhlého archivu.

## 💡 Rozšíření relevantní dlouhodobé paměti

Automatické návrhy dlouhodobých vzpomínek zůstávají odložené; nejprve navrhnout pravidla souhlasu a řešení rozporů.

- Vyhodnotit sémantické vyhledávání, synonyma a případné embeddingy pro lepší výběr relevantních vzpomínek.
- Navrhnout případné automatické návrhy vzpomínek, pravidla souhlasu a řešení rozporů; nyní se ukládá pouze výslovně.
- Při rozšíření dál rozlišovat původní zprávy, souhrny a odvozené informace, jejich zdroj a stáří.
- Paměť Miky budovat z jejích vlastních rozhovorů a výslovně převzatých údajů; historii běžného ChatGPT nepoužívat jako společnou historii ani jako automatický zdroj témat. Uživatel s oběma asistenty komunikuje jinak a o jiných věcech.

## 💡 Ověření volných formulací povelů a emoji odpovědí

- Vyhodnotit české/anglické parafráze, nejednoznačná zadání, skutečné přepisy STT a prodlevu s připojeným modelem; syntetické testy nepotvrzují spolehlivost interpretace.
- Vizuálně ověřit časování emoji a přednost animací se skutečnými hlasy, nahranými klipy a různými avatary; časování zůstává přibližné bez zarovnání na slova.

## 💡 Rozšíření a ověření tance podle živé hudby

- Vizuálně ověřit rozšířený pohyb a jeho doladění na uživatelově avatarovi: měkký obrat podřepu, zeslabení při ztrátě důvěry, souměrnost a návaznost tempa. Ověřit také další postavy a proporce; automatické testy kostry nenahrazují vizuální posouzení.
- Vyhodnotit další skutečnou hudbu a zlepšovat spolehlivost sledování rytmu, zejména husté synkopy a nejednoznačnost polovičního/dvojnásobného tempa.
- Rozšířit taneční prvky a choreografii o kroky a přechody se střídavým zvedáním chodidel; současná IK zachovává kontakt chodidel s podlahou.
- Doplnit nastavitelný časový posun synchronizace pohybu se slyšenou hudbou, včetně Bluetooth sluchátek.
- Doplnit zjišťování prvního beatu uvnitř nahraného tanečního klipu a automatické určování jeho BPM; nyní se BPM zadává ručně a první autorský beat se předpokládá v čase nula.
- Implementovat nativní zachytávání pro Linux přes monitory PulseAudio/PipeWire; registr poskytovatelů je připravený, funkční linuxový zdroj zatím není.
- Rozšířit ověření sdíleného zvuku na další kombinace prohlížečů a zařízení. Dosavadní uživatelské ověření a omezení Firefoxu jsou popsané v README.

## 💡 Rozšíření a doladění spontánních průpovídek

- Používáním doladit četnost, pestrost hlášek a jejich podání zvoleným hlasem.
- Volitelně doplnit občasné generování nových variant přes LLM.
- Případně rozšířit pohybový doprovod o pohupování nebo taneční prvky.
- Pro skutečně hudební pobrukování zvážit samostatné krátké zvukové prostředky postavy; nezavádět trvalé ukládání generovaných odpovědí ani audiohistorii.
- Případné faktické hlášky (například o počasí) podmínit odpovídajícím zdrojem dat.

## ❌ Mika jako doplněk ChatGPT: úspěšný, zakonzervovaný experiment

Rozhodnutí uživatele 17. listopadu 2026. Obousměrný MCP most, místní hlas, navazující otázky,
tanec při rozhovoru a Google Kalendář přes ChatGPT byly úspěšně živě ověřeny. Varianta se přesto
nezavádí jako hlavní režim: prvotní nastavení tunelu, klienta, pluginu a oprávnění je příliš složité
a při používání je nutné otevírat a aktivovat panel v příslušném rozhovoru.

Prototyp a testy zachovat pro případný návrat, dále automaticky nerozvíjet. Běžná Mika pokračuje
přes dosavadní ChatGPT API se svým přihlášením, historií a pamětí, bez pluginu a tunelu.
Pro občasné sdílení osobního kontextu preferovat ruční přenos zkontrolovaného přehledu z ChatGPT
do paměti Miky; automatickou synchronizaci ani převzetí historie nyní neimplementovat.
Výsledky a omezení eviduje [protokol experimentu](docs/CHATGPT_BRIDGE_PROBE.cs.md).
Samostatný námět přímého připojení Google Kalendáře a Úkolů zůstává evidovaný výše beze změny rozsahu.

## ❌ 3D prostředí avatara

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

Podpora dalších poskytovatelů zůstává odložená.

- Umožnit kromě ChatGPT použít jiné poskytovatele i lokální modely, například přes Ollama.
- Oddělit poskytovatele LLM od STT, TTS, historie a paměti tak, aby šel vyměnit bez přepisování celé aplikace.
- Vyřešit výběr modelu, streamování, přerušování a rozdílné možnosti kontextu jednotlivých poskytovatelů.
- Určit pravidla pro sdílení historie a paměti mezi poskytovateli a srozumitelně zobrazovat, kam se text odesílá.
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
