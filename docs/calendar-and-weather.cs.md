# Kalendář, počasí a připomínky

[Přehled dokumentace](../README.cs.md)

## Google Kalendář a Úkoly přes Google Personal Mode

V **Nastavení → Integrace → Google Kalendář a Úkoly** otevři **Google Personal Mode**.
V Googlu zvol vlastní osobní projekt, vytvoř klienta typu **Desktop app** a stáhni jeho JSON.
V Mice soubor vyber, klikni **Připojit Google účet** a odkazem **Přihlásit se přes Google**
otevři prohlížeč. Potvrď čtení kalendářů, jejich událostí a úkolů. [Postup Googlu](https://developers.google.com/workspace/guides/workspace-cli#quick_setup_personal_mode)

Tlačítko **Ověřit přístup ke Googlu** načte dostupné kalendáře a seznamy úkolů. Zaškrtni zdroje,
které má Mika používat, a klikni na **Uložit výběr zdrojů Google**. Prázdný výběr znamená, že
žádný zdroj není vybraný. Po novém připojení účtu vyber zdroje znovu.
U každého zaškrtnutého kalendáře vyber účel **Události**, **Jmeniny** nebo **Státní svátky**.
U kalendářů typu **Události** můžeš vybrat barvu. Levý panel zobrazuje až pět nejbližších
událostí s datem a časem. Barevný puntík před názvem události ukazuje zdrojový kalendář.
Po najetí na puntík se zobrazí název kalendáře.
Pod nimi ukazuje dnešní jmeniny a státní svátek, pokud je příslušný zdroj pro dnešek uvádí.
Kalendáře jmenin používá také denní přehled. Běžné přehledy událostí, připomínky a dotazy
na kalendář používají zdroje označené jako **Události**.
Pokud Google přístup odmítne, zkontroluj povolení Google Calendar API a Google Tasks API
v osobním projektu. Mika ukládá konfiguraci klienta a obnovovací token šifrovaně pro aktuálního
uživatele Windows. **Odpojit Google účet** odstraní místní token a požádá Google o odebrání
přístupu. Konfigurace klienta zůstane pro příští připojení.

**Interval aktualizace kalendáře** lze nastavit na 30 sekund nebo 1, 5, 10, 30 či 60 minut.
Výchozí je jedna minuta. Mika načte kalendáře také při startu backendu a po změně výběru.
Rozbalovací blok **Nadcházející události Google** při otevření načte události z vybraných
kalendářů na následujících 29 dní. Ukazuje začátek a název i u celodenních událostí a událostí
bez upozornění. Levý panel i seznam v nastavení při načtení zahrnují probíhající události
až do jejich konce.
Pro časované události převezme předstihy události nebo výchozí předstihy kalendáře. Upozornění
doručuje stejně jako místní připomínky. Přednost má hlas, pokud je dostupný. Jinak Mika použije
oznámení Windows. Při výpadku čtení počká na další úspěšné načtení kalendáře.
Pokud mezitím uplynulo několik předstihů, připomene poslední z nich, dokud událost nezačala.
Předstih nula se doručuje při začátku události s tolerancí jedné minuty.

Levý panel a rozbalovací blok **Nedokončené úkoly** zobrazují otevřené úkoly z vybraných
seznamů včetně úkolů bez termínu. Úkoly po termínu mají označení u data. Na otevřené úkoly se můžeš
zeptat i přímo povelem **„Miko, jaké mám nedokončené úkoly?“**.

Volba **Připomínat úkoly Google na dnešek a po termínu** je ve výchozím stavu vypnutá.
Po zapnutí Mika připomene každý takový úkol jednou denně v nastavený čas podle časového pásma počítače,
na kterém běží backend. Pokud je Mika v danou dobu vypnutá nebo jsou data nedostupná, připomínku
může doručit později téhož dne. Při doručení platí stejná pravidla jako u připomínek událostí.

Na vybrané kalendáře se můžeš zeptat i v psaném nebo hlasovém rozhovoru, například
**„Miko, co mám zítra v kalendáři?“** nebo **„Co mám v kalendáři 3. prosince?“**. ChatGPT a místní
modely Ollamy s podporou nástrojů dostanou výsledky jednoho vyžádaného dne z místního MCP nástroje
`list_calendar_events`. Dotaz funguje i mimo rozsah přehledu, zahrnuje celodenní události a používá
časové pásmo uživatele, pokud v dotazu neurčí jiné. Při použití ChatGPT se názvy a časy událostí
posílají modelu jako podklad pro odpověď. Rozhraní `/mcp` běží na místním backendu a vyžaduje jeho
přístupový token.

Přímé dotazy typu **„Co mám na příští týden v kalendáři?“** vyřizuje Mika místně přes MCP.
Hranice týdne od pondělí do neděle určuje podle času zařízení a odpověď sestaví přímo ze všech
načtených dnů. Nástroj `list_calendar_events_in_range` je dostupný také modelu pro další dotazy
na rozsahy do 31 dní.
U běžných dotazů na relativní období počítá data Mika. Nástroj `list_relative_calendar_events`
přijímá směr, jednotku a počet pro dny, týdny a víkendy v rozsahu do 31 dní. „Další tři týdny“
začnou příštím pondělím a každý víkend zahrnuje jen sobotu a neděli. Dotaz na oba víkendy vrátí
dvě samostatné skupiny.

## Denní přehled

V **Nastavení → Kalendář a připomínky → Denní přehled** lze nastavit datum a jmeniny, nedokončené úkoly,
dnešní události a předpověď počasí. Volby pro Google se zpřístupní po výběru příslušného zdroje.
Předpověď vyžaduje zapnuté počasí a výchozí nebo povolenou polohu. Datum je k dispozici vždy,
jmeniny přidá vybraný kalendář. Přehled zahrnuje i celodenní události a úkoly bez termínu nebo
s budoucím termínem. Při výpadku vybraného zdroje Mika přečte dostupné části.

Při zapnutém denním přehledu a detekci přítomnosti kamerou Mika přehled automaticky přečte jednou za místní den, nejdříve v nastavený čas. Výchozí čas 00:00 zachovává původní přehrání při prvním zaznamenání přítomnosti.
Počká na připravený hlas i na rozpoznávání, pokud je zapnuté. Přehled se přehraje, když je
uživatel stále před kamerou a neprobíhá jiná konverzace nebo přehrávání. Úspěšné přehrání si backend
pamatuje i po restartu a pro další otevřená okna. Samostatnou volbou lze automatické čtení vypnout.
Automatické čtení vyžaduje zapnutou kameru a syntézu řeči.
Pokud prohlížeč vyžádá interakci před přehráním, použij tlačítko **Povolit zvuk**.

Kdykoliv se můžeš zeptat hlasem nebo napsat **„Miko, přečti mi přehled dne“**.
Spouštěcí fráze upravíš v **Nastavení → Reakce na události → Denní přehled** pro aktuální
jazyk rozhovoru. Aktivní fráze najdeš v **Nápověda → Povely**. Vypnutí reakce nebo smazání
všech frází vypne vyvolání povelem v příslušném jazyce. Automatické čtení při zaznamenání
přítomnosti má vlastní volbu v kalendáři.
Mika odpověď sestaví přímo z dostupných zdrojů i při vypnutém jazykovém modelu.
U služby MET Norway se předpověď může vztahovat ke zbytku dne podle dostupných hodin.

## Místní datum, čas a počasí

Panel **Dnes** v levém sloupci rozhovoru zobrazuje datum a čas podle hodin a časového pásma zařízení.
Zobrazení se obnovuje po minutě a při návratu do záložky nebo okna.
Aktuální teplota ve °C a ikona ukazují modelové podmínky pro nastavenou polohu. Když je panel
zobrazený, kontroluje počasí po 1, 5, 10, 30 nebo 60 minutách. Počasí je ve výchozím nastavení zapnuté s intervalem 10 minut.
Četnost nových dat určuje poskytovatel. Při výpadku zůstane poslední dostupný údaj pro
stejnou polohu označený jako starší, nejvýše hodinu od jeho načtení.

V **Nastavení → Integrace → Počasí** lze zvolit poskytovatele a interval nebo vypnout počasí.
Výchozí [Open-Meteo](https://open-meteo.com/en/docs) je bez klíče a zdarma pro nekomerční použití.
[MET Norway](https://api.met.no/doc/locationforecast/HowTO) nabízí globální předpověď bez klíče.
Mika u něj opakuje dotaz až po vypršení platnosti uložené odpovědi. Odkazy na zdroje, licenci
a podmínky MET Weather API jsou v nastavení počasí.

Vybraný poskytovatel dostává souřadnice zaokrouhlené na dvě desetinná místa. Při výběru MET Norway platí podmínky MET Weather API. Souřadnice pocházejí
z prohlížeče nebo z vyhledání obce přes Open-Meteo. Z běžného zápisu celé adresy Mika vybere obec a případnou zemi, například z
„Václavské náměstí 68, 110 00 Praha 1, Česko“ použije „Praha, CZ“. Funguje také samotná obec,
obec se zemí nebo PSČ, která Open-Meteo zná.
Počasí při načtení samo nežádá o povolení polohy. Polohu prohlížeče používá při zapnuté volbě **Používat aktuální polohu z prohlížeče** a uděleném oprávnění. Jinak použije výchozí místo.
Výsledky geokódování a počasí se ukládají dočasně v paměti.
Ikony rozhraní i počasí používají lokální webfont [Phosphor Light](https://github.com/phosphor-icons/web)
pod licencí MIT. Počasí a jeho aktualizaci ověřují `python -m unittest tests.test_weather`
a `node tests/test_weather.cjs`.

S každou odeslanou otázkou se předá aktuální UTC čas, místní posun a časové pásmo z prohlížeče.
Funguje to i při vypnuté poloze a bez vyplněné adresy. „Dnes“ a „zítra“ se vztahují k tomuto času,
ne k hodinám domácího serveru. U webového vyhledávání má časové pásmo prohlížeče přednost před pásmem lokality.
Posun zachycuje i aktuální letní čas; zdrojem jsou hodiny zařízení. Pokud starý klient čas neposlal, použije se čas serveru.
Není potřeba povolovat polohu ani žádné další oprávnění. Čas se snímá při odeslání, nikoli pouze při otevření stránky.

### Výchozí a aktuální poloha

V **Nastavení → Můj profil** je volba **Používat aktuální polohu z prohlížeče** a pole
**Výchozí obec nebo adresa**.
Checkbox je při prvním použití vypnutý. Jeho stav patří konkrétnímu prohlížeči; statické místo je ve společné konfiguraci serveru.

- Vypnuto: s otázkou se odešle vyplněná statická obec nebo adresa. Prázdné pole znamená žádnou výchozí polohu.
- Zapnuto: prohlížeč po povolení poskytne souřadnice a odhad přesnosti. Při každé další otázce je vyžádáme znovu;
  prohlížeč může použít polohu starou nejvýše 30 sekund. Nepoužívá se průběžné sledování.
- Pokud přístup odmítneš, vyprší zjišťování nebo poloha není dostupná, použije se statické místo a panel vysvětlí proč.
  Odmítnutý přístup se v téže stránce nevyžaduje znovu; opětovný pokus umožní vypnutí a zapnutí checkboxu.
- Po obnovení stránky uložená zapnutá volba sama nevyvolá žádost o oprávnění. Při odeslání otázky
  si může prohlížeč vyžádat souhlas. Počasí použije polohu prohlížeče, jakmile je přístup povolený.

Souřadnice se neukládají do `localStorage` ani do samostatného souboru historie. Spolu se statickým místem
jsou kontextem odeslané otázky pro OpenAI; asistent může použitou oblast zmínit v odpovědi, která zůstane
v historii rozhovoru. Aktuální browserová poloha nahrazuje statickou. Místo výslovně uvedené v otázce má přednost.
Při cestování se předává také časové pásmo prohlížeče. Souřadnice a případné určení obce pro
odpověď zpracuje model s webovým vyhledáváním.

Geolokace potřebuje povolení prohlížeče a bezpečný kontext (HTTPS nebo lokální loopback).
Současný server je stále dostupný jen na tomto PC přes `127.0.0.1`; mobilní přístup po síti a HTTPS zatím nejsou nastavené.
Tato změna připravuje práci s polohou pro mobil, sama aplikaci na mobilu nezpřístupňuje.
Viz [Geolocation API](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition).
Ověření: `node tests/test_location.cjs`, `python -m unittest tests.test_location`.
Lokální kontroly: `node tests/test_web_frontend.cjs`, `node tests/test_settings_view.cjs`,
`python -m unittest tests.test_backend tests.test_chatgpt`.

## Naplánované úlohy

V **Nastavení → Kalendář a připomínky → Naplánované úlohy** vytvoř plán
s názvem, prvním datem a časem a opakováním jednou, denně, týdně nebo měsíčně.
Týdenní plán používá den týdne z prvního data. Měsíční plán používá stejný den měsíce,
v kratších měsících poslední den. Plán zachovává místní čas v časovém pásmu prohlížeče
při založení. Lze jej upravit, dočasně vypnout nebo smazat. Nejbližší výskyty zapnutých
plánů zobrazuje levý panel.

- **Připomínka** přečte zadaný text nebo název plánu.
- **Úloha AI** odešle zadání právě vybranému modelu a doručí výsledek jako upozornění.
  Volitelně zahrne rozhovory z předchozích až 31 celých místních dní (nejvýše 1 000 zpráv
  a 100 000 znaků) a dostupné související souhrny projektů, nebo použije vyhledávání na webu.
  ChatGPT vyžaduje povolení požadavků AI
  na pozadí a online přístupu. Ollama pro webové vyhledávání vyžaduje příslušnou konfiguraci a model
  podporující nástroje. Přiložená historie se předává vybranému modelu.

Příklady:

- Pondělí v 8:00, týdně, úloha AI s historií 7 dní: „Shrň projekty, které jsem řešil minulý týden,
  a u každého uveď, kde jsme skončili a jaké kroky zbývají.“
- Středa v 9:00, týdně, úloha AI s vyhledáváním: „Shrň důležité novinky z posledních sedmi dní
  v AI, Home Assistantu, PHP a JavaScriptu a uveď odkazy na zdroje.“

Jednorázová připomínka je plán typu **Připomínka** s opakováním **Jednou**.
Všechny dříve uložené místní připomínky se automaticky převedou na tyto plány.
Plány a jejich výsledky se ukládají do `conversations.sqlite3` v tabulkách `schedules` a `scheduled_runs`. Backend provádí úlohy během běhu
Miky, výsledky doručuje stejně jako připomínky a poslední výsledek je vidět u plánu.
U opakovaných plánů je vidět příští plánované spuštění a plánovaný i skutečný čas posledního
spuštění. U jednorázových plánů se zobrazuje pouze plánovaný a skutečný čas spuštění.
U výskytů z doby před zavedením evidence skutečného času spuštění je tento čas neznámý.
Po výpadku zpracuje nejvýše jeden zmeškaný výskyt a pokračuje nejbližším budoucím termínem.
Při opětovném zapnutí vypnutého plánu se zmeškané výskyty přeskočí. Přerušení nebo chyba
se zaznamená jako výsledek úlohy; opakovaný plán pokračuje dalším termínem. Vypnutí plánu
ruší budoucí spuštění, již zahájený požadavek dokončí.

## Připomínky

Zvoneček v liště konverzace otevírá **Upozornění**, samostatnou historii spuštěných připomínek. Číslo u ikony udává počet nepřečtených položek. Kliknutím na položku ji označíš jako přečtenou; otevření seznamu, hlasové přehrání ani doručení přes Windows stav přečtení nemění. Seznam nejprve zobrazí posledních 20 položek; **Načíst další** zpřístupní starší. Plány, historie a stav přečtení se ukládají do společné `.local/conversations.sqlite3` v tabulkách `schedules`, `scheduled_runs`, `reminders` a `notifications` a zůstávají zachované po restartu i smazání naplánované připomínky. Opakované pokusy o doručení používají stejnou položku. Historie začíná připomínkami spuštěnými po instalaci této funkce; dříve dokončené připomínky se nedoplňují. Připomínky i historie upozornění včetně stavu přečtení jsou součástí záloh a obnovy databáze. `notifications.reminder_id` odkazuje cizím klíčem na `reminders.id`; tabulka `reminders` uchovává historické zdroje upozornění i po odstranění plánu. Při prvním spuštění se automaticky převedou původní `reminders.json` a `notifications.sqlite3`, včetně ID a stavu přečtení. Původní soubory zůstanou nedotčené a po úspěšném převodu se již nepoužívají. U starších upozornění, jejichž připomínka už byla smazána, se uchová původní ID a text; neznámé časy připomínky zůstanou prázdné. Starší zálohy tato data neobsahují.

V **Nastavení → Kalendář a připomínky → Naplánované úlohy** vytvoř plán typu **Připomínka**. Pro jednorázovou připomínku vyber **Jednou**. Server kontroluje jejich čas, dokud běží. K hlasovému přehrání musí být otevřená stránka aplikace.

Po dosažení času dostane přednost hlasové přehrání. Pokud je zvuk ztlumený tlačítkem v hlavičce,
hlas je vypnutý, stránka je zavřená, běží úspora prostředků nebo se hlasové přehrání nepodaří
dokončit, převezme doručení oznámení Windows. Připomínka se označí jako dokončená po potvrzení
přehrání nebo po přijetí oznámení systémem. Neúspěšné doručení se opakuje. Na ostatních systémech
čeká připomínka na hlasové přehrání. Dříve dokončené připomínky se automaticky neobnovují.
