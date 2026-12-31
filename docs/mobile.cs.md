# Mika v telefonu s Androidem

[Přehled dokumentace](../README.cs.md)

Telefon uchovává poslední přehled z PC, přijímá poznámky a připomínky a vykresluje Miku přímo
v telefonu. Pro nové odpovědi v rozhovoru musí na PC běžet Mika a být dostupný vybraný model.
První vývojové sestavení podporuje Android 10 a novější.

Pro rozhovory s ChatGPT v telefonu platí volba **Povolit hledání aktuálních informací na internetu**
v **Nastavení → AI model a chat (LLM)** na PC. Když je hledání zapnuté, model může například
ověřit předpověď počasí na webu.

## Poloha a čas v rozhovoru

Při odesílání otázky si Mika může vyžádat oprávnění k přibližné poloze. Pokud ho povolíš,
telefon připojí k otázce přibližné souřadnice a odhad přesnosti. Při vypnuté poloze nebo zamítnutém
oprávnění použije Mika výchozí místo z nastavení PC, pokud je vyplněné. Když má aplikace oprávnění,
ale telefon do 3,5 sekundy nezíská polohu starou nejvýše dvě minuty, odešle otázku bez polohy.
Místo výslovně uvedené v otázce má přednost. Oprávnění můžeš změnit v nastavení Androidu
u aplikace Mika v části **Oprávnění → Poloha**.

Čas, časové pásmo a aktuální posun vůči UTC posílá telefon i při vypnuté poloze. Podle nich Mika
vyhodnocuje například „zítra“ a „tento týden“. Přehled **Dnes** dál používá nastavení PC.

## Nástroje v rozhovoru

Telefon využívá připojení Home Assistantu, kalendáře, webové hledání a další nástroje dostupné
vybranému modelu na PC. Příkazy vyžadující otevřený editor ve webovém rozhraní PC zadávej na PC.
Při čekání telefon sleduje konkrétní otázku. Když se spojení přeruší po odeslání příkazu,
zkontroluj před jeho opakováním výsledek v rozhovoru nebo stav zařízení.

## Instalace a připojení

1. Na PC aktualizuj závislosti Miky ze souboru `requirements.txt` a spusť Miku. V nastavení
   rozbal **Telefon s Androidem**. Vyber místní IPv4 adresu PC. Pokud používáš Tailscale na PC
   i telefonu, můžeš rovnou vybrat také jeho adresu ve VPN.
2. V telefonu otevři soubor `app-debug.apk` a potvrď instalaci. Při prvním spuštění povol
   oznámení, pokud má telefon doručovat připomínky.
3. Na PC klikni na **Spárovat telefon**. Telefon i PC musí mít v tuto chvíli síťové spojení.
   V aplikaci klepni na **Načíst QR kód** a namiř fotoaparát na kód v nastavení Miky. Pokud
   čas vyprší, vygeneruj nový kód. Po spárování obnov seznam zařízení na PC.
   Telefon se v něm zobrazí pod názvem svého modelu.
4. V telefonu v **Nastavení → Připojení** můžeš upravit místní i vzdálenou adresu. Obě mají tvar
   `https://adresa:port`. Mika nejprve zkusí místní spojení, poté druhou adresu.
   U obou ověří certifikát z QR kódu. Během výpadku zůstávají dostupné naposledy načtené údaje.

PC používá samostatný port HTTPS uvedený u QR kódu (výchozí TCP 8767). Ve firewallu povol
příchozí spojení jen z vybrané domácí sítě nebo VPN. Běžné webové rozhraní zůstává na místní adrese.
Volba **Odebrat přístup** zneplatní token konkrétního telefonu. Po odpojení zařízení v telefonu můžeš
smazat i jeho data a znovu ho spárovat. Před vymazáním zkontroluj počet neodeslaných položek.
Všechny spárované telefony sdílejí rozhovory, projekty, připomínky, poznámky a souhrny z hodinek.
Přístup můžeš každému telefonu odebrat zvlášť.

## Vzhled

V **Nastavení → Vzhled** je ve výchozím stavu zapnutá volba **Převzít vzhled z PC**.
Po synchronizaci telefon použije motiv a barvu webové verze Miky. Poslední nastavení
si pamatuje i bez připojení. Před prvním přenosem používá tmavý zelený motiv.

Klepnutím na světlý nebo tmavý motiv či na barevný vzorek si zvolíš vlastní vzhled telefonu.
K dispozici je všech sedm barev z webu. Výběr se projeví hned a uloží se jen v telefonu.
Zapnutím volby **Převzít vzhled z PC** se vrátíš k poslednímu přenesenému nastavení.

## Avatar a hlasové povely

Po aktualizaci restartuj Miku na PC a obnov její stránku, aby začala posílat nové údaje o hudbě.
Při otevřené Mice telefon každých pět sekund kontroluje výběr avatara, reakce a nastavení
animací na PC. Změny použije automaticky i během tance. Při prvním přenosu se stáhne
vybraný model VRM a vlastní animace přiřazené povelům, dotykům nebo události klidu. Telefon je uloží
pro použití bez připojení. Při výběru Jarvise na PC se pro pohyb postavy použije poslední
vybraný model VRM. Před prvním spárováním je k dispozici výchozí postava z APK.

V rozhovoru i při tanci ovládáš pohled přímo na ploše avatara.

- Krátkým klepnutím spustíš reakci přiřazenou zasažené části těla. Na PC ji nastav
  v **Reakcích na události → Oblasti dvojkliku**. Na telefonu stačí jedno klepnutí.
  Mika přehraje přiřazenou animaci a případnou repliku zobrazí přes scénu. Pokud máš zapnutou
  syntézu řeči, také ji vysloví.
- Tažením jedním prstem do stran Miku otočíš. Tažením nahoru a dolů se na ni podíváš
  zespodu nebo shora.
- Roztažením dvou prstů pohled přiblížíš, stažením oddálíš. Pohybem obou prstů stejným
  směrem posuneš postavu v obraze. Posun a přiblížení můžeš kombinovat.

Pro posun stránky rozhovoru začni táhnout mimo plochu avatara.

V rozhovoru můžeš třeba říct **zamávej levou rukou**. Při prázdném vstupu Mika rozpoznaný
povel provede hned. Napsaný povel potvrď tlačítkem pro odeslání.
Telefon přehraje gesto a zobrazí odpověď z **Reakcí na události**. Tam můžeš na PC měnit
povely i animace. Pohyby v klidu a náhodné animace přebírá telefon z nastavení avatara.
Pro náhodné animace zapni jejich přehrávání na PC a přiřaď animace události klidu.

## Rozpoznávání a syntéza řeči

V **Nastavení** nebo přes **Řeč** v rozhovoru vyber zvlášť rozpoznávání řeči (STT) a syntézu
řeči (TTS). Před prvním diktováním zvol způsob rozpoznávání. Pro čtení odpovědí je výchozí
systémový hlas Androidu. Volby zůstanou uložené i po zavření aplikace.

| Režim | Rozpoznávání řeči | Syntéza řeči |
| --- | --- | --- |
| Android – systémové (automatické) | Systémová služba může použít internet. | Systémový hlas může použít internet. |
| Android – výhradně offline | Android 13 nebo novější musí potvrdit, že má pro vybraný jazyk stažený model. | Mika použije nainstalovaný hlas pro daný jazyk, který nevyžaduje síť. |
| MIKA PC | Telefon posílá zvuk z mikrofonu do PC. Po klepnutí na **Dokončit nahrávání** PC přepíše celou nahrávku. Limit je 65 sekund. | Telefon pošle text na PC a přehrává přicházející zvuk. Hlas, rychlost a hlasitost přebírá z PC. |
| Vypnuto | Otázku můžeš napsat. | Odpověď se zobrazí jako text. |

Jazyk řeči se řídí nastavením komunikace na PC. Pro rozpoznávání můžeš na PC vybrat jiný
jazyk. Pro výhradně offline rozpoznávání vyber konkrétní jazyk. Při automatické detekci
nemůže telefon předem ověřit, že má potřebný model. Chybějící jazyk nebo hlas můžeš
doinstalovat v nastavení Androidu. Potom znovu otevři výběr režimu.

U volby **MIKA PC** uvidíš, zda zvolená služba běží na počítači, nebo využívá cloud.
Mika použije službu nastavenou na PC při zahájení přepisu nebo syntézy. Pro přepis stačí
spuštěná Mika na PC a spojení se spárovaným telefonem. Při výpadku spojení nebo nedostupnosti
jazyka zůstane vybraný režim uložený a funkce se pozastaví. Jiný režim můžeš vybrat ručně.

Hlasový výstup platí pro odpovědi v rozhovoru, gesta i reakce na dotyk. Mika vynechá značky
formátování Markdownu a u odkazu přečte jeho popisek. I při místním přepisu se po odeslání
otázky do rozhovoru přenese její text do PC.

## Na cestách

- **Rozhovor.** Vyber název rozhovoru nebo projekt a související rozhovor. Nadiktovanou otázku
  můžeš před odesláním upravit. Poslední odpověď si můžeš znovu poslechnout a čtení zastavit.
- **Schránka.** Z Androidu sdílej odkaz, text, JPEG, PNG, WebP nebo PDF. Tlačítkem **Fotografie**
  pořídíš snímek přímo v Mice. U přílohy je limit telefonu 5 MiB. Přidej zadání a vyber rozhovor.
  **Uložit poznámku** odloží položku, zatímco **Odeslat teď** vyžaduje dostupné PC. Zástupce
  rychlé poznámky najdeš po podržení ikony Miky. Na PC najdeš poznámky v nastavení telefonu,
  odkud je můžeš vložit do vstupu chatu. Neodeslanou přílohu můžeš otevřít i bez připojení.
  Po doručení zůstane soubor na PC. Telefon si při otevření poznámky znovu stáhne její přílohu,
  proto k tomu potřebuje spojení s PC.
- **Dnes.** Přehled si můžeš poslechnout. Jeho obsah závisí na připojených zdrojích kalendářů
  a úkolů a na nastaveném místě pro počasí na PC. Připomínky můžeš vytvořit i bez PC, odložit
  o deset minut nebo označit jako hotové. Android může kvůli úspoře baterie posunout čas doručení.
  Automatickou synchronizaci na pozadí plánuje systém. Pro okamžité obnovení klepni na **Synchronizovat**.
  Na připomínku, oznámení nebo výsledek naplánované úlohy můžeš odpovědět v rozhovoru.
  Oznámení můžeš označit jako přečtené.
- **Hodinky.** V aplikaci výrobce povol zápis do Health Connect. V Mice vyber údaje pro
  místní čtení, povol je v systému a zvlášť zvol souhrny pro PC. Rozsah dat závisí na tom, co
  výrobce skutečně zapisuje. Přenos na PC je ve výchozím stavu vypnutý.
  V telefonu uvidíš zdroj a čas aktualizace dostupných měření, čas probuzení a postup k vlastnímu
  cíli kroků. Týdenní přehled porovnává kroky, spánek a tréninky se stejnými dny minulého týdne.
  Při synchronizaci Mika kontroluje změny za posledních čtrnáct dní. Před odesláním čekajících
  údajů znovu ověří oprávnění ke čtení i předávání konkrétního ukazatele.
  Na PC najdeš pod hodinami v přehledu **Dnes** rozbalovací část **Hodinky**.
  Zobrazuje poslední dostupný den a po rozbalení kroky, vzdálenost, délku spánku a počet tréninků
  za dnešek a šest předchozích dní. Chybějící údaje vynechá. Nová měření za stejný den opraví
  předchozí hodnotu.
- **Hodinky v rozhovoru.** V nastavení PC v části **Telefon s Androidem** můžeš zapnout
  **Zahrnout do rozhovoru souhrny z hodinek za posledních 7 dní**. Výchozí stav je vypnuto.
  Po zapnutí Mika přidá ke každé otázce pro vybraný model dostupné denní součty. Nastavení
  platí pro místní i online modely a rozhovory z PC i telefonu. Po vypnutí se další souhrny
  nepřidávají. Dosavadní odpovědi v historii zůstávají.
- **Tanec.** Pusť hudbu v přehrávači, otevři Miku a zvol **Tanec**. Vyzkoušej přehrávání
  s potvrzením systémového dialogu nebo Visualizer. Některé aplikace nepředávají použitelný
  signál. Mikrofon zapni jen pro poslech okolí. **MP3** otevře vybraný místní soubor.
  Pro hudbu z PC povol na počítači sdílení rytmu v nastavení telefonu a spusť analýzu hudby.
  V chatu, portrétu a na obrazovce tance se Mika automaticky připojí ke sdílenému rytmu.
  Tlačítkem **PC** se ke sdílení vrátíš po použití jiného zdroje. Přenášejí se výsledky analýzy
  hudby včetně tempa, fáze a energie jednotlivých pásem. Když telefon na chvíli ztratí spojení,
  přenos se sám obnoví. Při skrytí aplikace se příjem pozastaví. Rytmus, intenzitu pohybu, otáčení,
  odezvu a přiřazené taneční animace upravíš na PC.
  Pokud přehrávač analýzu nepovolí, můžeš v telefonu říct **Miko, zatanči** nebo zvolit
  **Samostatný tanec**. Mika tančí bez synchronizace s hudbou. Povel upravíš na PC v reakcích
  na události pro spuštění tance. Telefon si oslovení a povely stáhne při synchronizaci.
  Pokud sis už některé povely upravil, doplň do seznamu vlastní variantu pro tanec.

## Sestavení testovacího APK ve Windows

Použij JDK 17, Android SDK s platformou 36 a sestavovacími nástroji 35.0.0, Node.js a Python
z projektového prostředí. Nastav `JAVA_HOME` a `ANDROID_HOME` podle umístění těchto nástrojů.
Příkazy spusť v PowerShellu v kořeni projektu. Pokud máš balíčky Node už nainstalované,
můžeš první krok vynechat.

```powershell
npm ci
.\.venv\Scripts\python.exe scripts/package_mobile_avatar.py
.\mobile\gradlew.bat -p mobile :app:assembleDebug :app:testDebugUnitTest
```

Skript vloží do APK místní model VRM a webovou scénu s animacemi Miky. Výsledek najdeš v
`mobile/app/build/outputs/apk/debug/app-debug.apk`. Gradle používá
ladicí podpis vývojového počítače. Při aktualizaci přes původní instalaci použij stejný podpis.
Odinstalováním přijdeš o místní profil, neodeslané poznámky i připomínky uložené pouze v telefonu.
