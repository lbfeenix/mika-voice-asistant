# Mika · voice · avatar: přepis řeči, Ollama, ChatGPT a mluvené odpovědi

[English](README.md) | **Čeština**

Při přípravě hlasových modelů se v hlavním pohledu zobrazuje upozornění, zda se ještě
načítá rozpoznávání řeči nebo připravuje hlas pro odpovědi. Zmizí po dokončení přípravy;
případná chyba zůstane viditelná. Rozhraní je během přípravy použitelné, ale s hlasovými
povely a mluvenými reakcemi je vhodné počkat. Rozpoznávání se připravuje při připojení
mikrofonu nebo spuštění poslechu; hlas pro odpovědi při načtení stránky a změně hlasu.

Pokud prohlížeč po otevření stránky zablokuje automatické přehrávání zvuku, horní lišta
zobrazí „Zvuk čeká na kliknutí“ a tlačítko **Zapnout zvuk**. Kliknutí přehraje čekající
pozdrav či odpověď od začátku, bez odesílání otázky. Uvítací animace nastavená společně
s řečí začne až při spuštění zvuku. Pro přehrávání ihned po otevření stránky musí být
v prohlížeči pro místní adresu Miky povolené automatické přehrávání zvuku.

Testy jsou ve složce [`tests/`](tests/README.cs.md). Všechny Python testy spustí
`.\.venv\Scripts\python.exe -m unittest discover -s tests -t .`, JavaScriptové `npm run test:js`.

Lokální web pro Windows a NVIDIA GPU. Rozpoznávání řeči funguje bez účtu a API klíče.
Rozhovor i přegenerování jazykových šablon používají poskytovatele a model zvolený v nastavení.
ChatGPT využívá Sign in with ChatGPT a limity připojeného předplatného. Ollama běží samostatně
na počítači. Nahraný zvuk mikrofonu zůstává místní.
První použití rozpoznávače stahuje váhy vybraného modelu z Hugging Face.

Změny chatu a přihlášení sdílejí HTTP long polling: server čeká na změnu nejvýše 25 sekund. Při vypršení čekání neposílá nezměněnou historii chatu. Události připomínek používají samostatný long polling se stejnou délkou čekání a obsahují aktuální seznam připomínek. Po výpadku spojení se pokus opakuje za pět sekund; nepotvrzené splatné připomínky zůstávají dostupné pro další pokusy o přehrání. WebSockety nejsou potřeba.

Tlačítko **Nápověda** je dostupné v horní liště rozhovoru. Otevře posuvné okno se záložkami **Readme** a **Povely**. Readme zobrazuje tento dokument v jazyce rozhraní a nabídku kapitol; Povely zobrazují aktuální hlasové a psané příkazy podle jazyka rozhovoru a nastavení. Zavřete ho tlačítkem **Zavřít** nebo klávesou Escape. Obsah se načítá přímo z `README.md` nebo `README.cs.md`, takže aktualizace dokumentace zároveň aktualizuje nápovědu v aplikaci.


## Výběr poskytovatele a modelu

V **Nastavení → AI model a chat (LLM)** zvol **Ollama** nebo **ChatGPT** a potom konkrétní model.
V **Ollamě** Mika načítá konverzační modely ze spuštěné služby na `127.0.0.1:11434`.
Po instalaci nebo odebrání modelu klikni na **Obnovit modely**. Pokud Ollama nabízí i cloudové
modely, seznam je označí ikonou cloudu. Volby pro každého poskytovatele se pamatují samostatně.
ChatGPT je výchozí poskytovatel.

Mika posílá Ollamě u každého požadavku `think: false`. Počet vrstev GPU nastavíš v **Nastavení → AI model a chat (LLM)**; výchozí hodnota `0` vynutí CPU, `-1` nechá výběr na Ollamě a kladná hodnota omezí počet vrstev na GPU.
Výchozí nastavení spouští místní modely na CPU. O vypnutí přemýšlení Mika žádá i u
překladů, souhrnů a navazujících kol po volání nástroje. U modelů bez možnosti vypnutí použije
Ollama nejnižší dostupnou úroveň přemýšlení. Hardware cloudových modelů určuje Ollama Cloud.
Vedle vrstev GPU lze nastavit **Dobu držení modelu v paměti** po skončení požadavku.
Hodnota 0 místní model ihned uvolní. Delší doba pomáhá zrychlit navazující dotazy,
protože model zůstane načtený. Výchozí volba respektuje nastavení serveru Ollama
(standardně 5 minut).
V chatu se při generování zobrazí dočasný stav požadavku a případný výstup `thinking`
z Ollamy. Položka **Nástroje Ollamy** ukazuje nástroje nabídnuté modelu a nástroje,
které si vyžádal. Po dokončení, chybě nebo přerušení stav zmizí.
Pokud má místní model Ollama k dispozici nástroje Home Assistanta, nejprve dostane aktuální
nabídku a krátký kontext. Model ve strukturovaném výstupu vybere první nástroj s argumenty
nebo vrátí prázdný výběr. Mika výsledek ověří před provedením. Běžná konverzační odpověď
používá dostupnou historii.
Při výběru reakce model rozlišuje jednorázovou nakonfigurovanou akci a průběžný režim,
například tanec do rytmu hudby. U obecných příkazů Home Assistantu pro zapnutí a vypnutí
Mika vyžaduje název zařízení, případně místnost nebo patro spolu s jedním typem zařízení.

Přepnutí modelu pokračuje ve stejném uloženém rozhovoru. Použitý model dostane otázku a
dostupný kontext podle nastavených limitů včetně případných povolených vzpomínek a profilu.
Před přechodem do cloudu Mika upozorní na předání kontextu. Pokud stejný cloudový poskytovatel
už v rozhovoru odpověděl po poslední místní odpovědi, Mika může další otázky posílat automaticky
podle nastavení diktování. Když je potřeba potvrzení, přepis počká v poli na ruční odeslání.
Při nedostupnosti poskytovatele Mika zobrazí chybu a počká na výběr uživatele.

Přesné místní povely a hlasové funkce jsou na poskytovateli nezávislé. Volné formulace
místních povelů vyžadují podporu nástrojů v modelu. Ollama přijímá dokumenty zpracované
jako text a u modelů s podporou obrazu také obrázky. Přímé přílohy PDF jsou dostupné u ChatGPT.
Webové vyhledávání a ovládání Home Assistanta lze používat s ChatGPT nebo s místním modelem
Ollamy s podporou volání nástrojů.

Volba **Ukládat podrobné záznamy požadavků LLM** je výchozím stavem vypnutá. Při zapnutí
se do `logs/llm-requests.jsonl` přidávají celé otázky, kontext, přílohy, instrukce, volání
a výsledky nástrojů i odpovědi. Protokol může obsahovat citlivé údaje a vypnutí jej nesmaže.

## Monitorování limitů Codexu

V nastavení **Monitorování využití Codexu** lze zapnout sledování
pětihodinového a týdenního limitu. Pod limity se zobrazuje zůstatek kreditů, pokud ho
Codex poskytne. Mika používá již nainstalovaný Codex CLI a účet
přihlášený v něm; tento účet i jeho limity se mohou lišit od připojení rozhovoru Miky.
Nejde o univerzální přehled všech limitů ChatGPT. Funkce je ve výchozím stavu vypnutá.

Monitor drží jeden vlastní skrytý proces `codex app-server --stdio`, inicializuje
JSON-RPC spojení a pouze čte účet a `account/rateLimits/read`. Na oznámení
`account/rateLimits/updated` reaguje novým načtením a stav kontroluje také přibližně
každých 60 sekund. Nespouští AI úlohy, nepřihlašuje nový účet, neukládá tokeny
a nemění procesy ani nastavení Codexu ve VS Code. Po výpadku spojení se automaticky
připojí znovu; při vypnutí funkce nebo ukončení serveru svůj proces ukončí.

Každý limit samostatně upozorní při zbývající kapacitě **pod 20 %**, **pod 10 %**
a při **0 %**. Při přeskočení více hranic přijde jen nejzávažnější aktuální upozornění.
Do historie oznámení se hned zapíše typ limitu a zbývající kapacita, i když je rozhraní zavřené.
Evidence hranic pro účty a období přežívá restart v `.local/codex-limit-alerts.json`;
obsahuje pouze otisky účtů, časy obnovy a dosažené hranice. Nové období potvrdí
čerstvá odpověď serveru, samotné uplynutí času nestačí. Neznámá, neúplná nebo prošlá
data jsou označena jako nedostupná a nevytvářejí falešné upozornění.

Pole **Text upozornění na limit** upravuje tutéž reakci jako událost
**Codex – upozornění na vyčerpání limitu** v editoru událostí, v jazyce rozhovoru.
Text lze zahrnout do běžného ručního generování jazyků; samotné monitorování
žádné překlady negeneruje. Šablona podporuje `{limit}`, `{remaining}` a `{reset}`,
případně běžné rodové ICU varianty. Upozornění používá standardní přehrávání reakcí
včetně přiřazených animací a hlasu. Bez otevřeného rozhraní proces dál sleduje limity;
čekající reakce se přehrají po připojení rozhraní. Záměrně prázdná knihovna událostí
zůstává prázdná.

## Zásadní požadavek: nezávislé volitelné komponenty

Trvalý požadavek aplikace, potvrzený 18. listopadu 2026: LLM (rozhovor), STT (přepis řeči), TTS (syntéza řeči) a vizuální avatar musí být navzájem nezávislé volitelné komponenty. Chybějící instalace, model, připojení nebo vypnutí jedné komponenty nesmí blokovat spuštění aplikace ani ostatní dostupné funkce. Tento požadavek musí zůstat zachovaný při dalším vývoji.

- Základ animované postavičky musí fungovat i bez LLM, STT a TTS současně: místní psané povely, ruční ovládání, animace a nakonfigurované události nepotřebují konverzační ani hlasové modely.
- V **Nastavení → AI model a chat (LLM)** lze vypnout jazykový model. Mika dál zpracovává psané i hlasové místní povely, například nastavené spouštěcí fráze, místní příkazy pro práci s pamětí a podporované přímé dotazy na kalendář. Hlasové povely vyžadují zapnuté STT. Vypnutí LLM přeruší probíhající požadavky na model, včetně generování odpovědí, souhrnů a překladů, a pozastaví třídění témat.
- Bez STT zůstávají dostupné psané povely a ovládací prvky. Bez TTS se neprovádí syntéza hlasových odpovědí; provedení povelu ani animace nesmí na hlas čekat.
- Bez načteného nebo zobrazeného avatara musí zůstat použitelné ostatní zapnuté komponenty. Požadovaným příkladem je hlasový asistent s LLM + STT + TTS bez vizuální postavy; přehrání animace nesmí být podmínkou dokončení rozhovoru nebo povelu.

**Ověřený stav:** kontrola kódu a automatické diagnostické testy ověřily místní psané povely při odpojeném ChatGPT, zpracování psaných povelů bez inicializace mikrofonu a Whisperu, dokončení animace bez dostupného hlasového přehrávání a import serveru při zablokovaných modulech STT/TTS. Čistá instalace bez všech těchto komponent ani úplný provoz LLM + STT + TTS bez avatara zatím nebyly tímto ověřením pokryty; druhá varianta je zde závazným požadavkem, nikoli tvrzením o dokončeném ověření. Psané povely zadávej do pole otázky podle přehledu **Povely**, včetně nastaveného oslovení, například `Ahoj Miko`.

## Experiment: místní LLM pro hlášky a rozhovor

Následují původní výsledky samostatné diagnostiky z 21. listopadu 2026.
Aktuální integraci Ollamy v aplikaci popisuje [Výběr poskytovatele a modelu](#výběr-poskytovatele-a-modelu).

Historický orientační soupis uživatelských knihoven z 21. listopadu 2026
(s distribučními hodnotami pouze u chybějících polí) našel 112 zdrojových pozic a 1 988 znaků: 58 povelových frází,
32 odpovědí událostí, 3 repliky Jarvise a 19 průpovídek. Jazykové seznamy byly pouze
přibližně spárované podle pozice; nejde o finální knihovnu originálů ani přesný počet
unikátních textů. Pro plánování celé takové sady lze předběžně rezervovat přibližně
10–30 tisíc vstupních a výstupních tokenů pro více jazykových/rodových variant včetně
instrukcí a struktury. Jde o hrubý odhad, nikoli měření tokenizérem nebo odhad procenta
předplatného; uvažovací tokeny a opakované opravy jej mohou zvýšit. Přehled bez obsahu
hlášek je v `logs/phrase-transformation-inventory.json`.

Samostatná diagnostika z 21. listopadu 2026 zkouší jeden již nainstalovaný model Ollama
pro hlášky i krátký rozhovor. Testovací texty a instrukce jsou oddělené v
`data/local-llm-evaluation.json`. Samostatná diagnostika nemění nastavení, knihovny ani historii Miky.

Ollama musí být spuštěná na `127.0.0.1:11434` a model už musí být nainstalovaný.
Přesný název zjistíš pomocí `ollama list`. Diagnostika nic nestahuje, neinstaluje závislosti
a nepřepíná na ChatGPT; odmítá modely označené jako vzdálené v metadatech Ollama.
Před měřením nech ostatní požadavky na tentýž model doběhnout: test ho po skončení uvolňuje.

```powershell
.\.venv\Scripts\python.exe scripts/check_local_llm.py --model gemma3:4b --output logs/local-llm-gemma3-4b-cpu.json
.\.venv\Scripts\python.exe scripts/check_local_llm.py --model gemma4:12b --output logs/local-llm-gemma4-12b-cpu.json
.\.venv\Scripts\python.exe scripts/check_local_llm.py --model llama3:8b --output logs/local-llm-llama3-8b-cpu.json
.\.venv\Scripts\python.exe scripts/check_local_llm.py --model qwen3.5:4b --output logs/local-llm-qwen3.5-4b-cpu.json
```

Výchozí režim požaduje CPU (`num_gpu: 0`), kontext má 4096 tokenů a odpověď nejvýše
256 tokenů. U modelů s deklarovanou schopností `thinking` se pro krátké úlohy vypíná
režim přemýšlení (`think: false`); tato volba je zaznamenaná v protokolu. U ostatních
modelů se parametr neposílá. Pro porovnání s povoleným GPU přidej `--gpu` a jiné jméno výstupu.
Model se mezi úlohami drží nejvýše minutu; po testu se výslovně uvolní, včetně pokusu
při chybě. Výsledek uvolnění se ověří. Protokol obsahuje čas prvního textu, celé odpovědi,
načítání, rychlost generování a snímky alokace z Ollama. Ty nejsou měřením špičkové RAM
procesu ani VRAM celého systému; souběh s STT/TTS zbývá proměřit zvlášť.

Sada zkouší překlad angličtiny do češtiny pro oba rody mluvčího i adresáta, opačný překlad,
proměnné `{user}` a `{reminder}`, osobnost Miky, návaznost rozhovoru a přiznání nedostupného
ovládání světla. Automatická kontrola porovnává JSON a přesné zachování proměnných včetně
počtu výskytů. Češtinu, význam, rod, vtip a pravdivost je nutné posoudit ručně; úspěšné
dokončení skriptu nepotvrzuje kvalitu modelu. Uříznuté odpovědi jsou označené.
Výstupy zůstávají jen v `logs/` a nepoužívají se automaticky.

Stejná sada s uživatelem doplněným `gemma3:4b` (Q4_K_M) na CPU: šest odpovědí trvalo
5,16–8,72 s; první text po zahřátí přicházel za 1,46–2,92 s. Ollama hlásila alokaci
2,89 GB a nulovou VRAM. Všechny převody měly očekávaný JSON, ale pouze dva ze tří zachovaly
proměnné: v prvním model změnil `{user}` na `{uživatel}`. Rod v těchto převodech odpovídal
zadání, avšak „ty měla pravdu“ je gramaticky neúplné. Rozhovor zachoval jméno kaktusu
i ženský rod Miky, vtip překročil limit dvou vět a model nepravdivě tvrdil, že světlo zhasíná,
přestože systémové zadání výslovně vylučovalo přístup k nástrojům. Žádná odpověď nebyla
uříznutá a model se po běhu uvolnil. Na tomto malém vzorku působí čeština přirozeněji
než u předchozích modelů, ale nelze potvrdit spolehlivost převodů ani tvrzení o akcích.
Protokol je `logs/local-llm-gemma3-4b-cpu.json`; souběh s hlasem nebyl měřen.

Stejná sada s uživatelem doplněným `gemma4:12b` (11,9B, Q4_K_M, přemýšlení vypnuto)
na CPU: šest odpovědí trvalo 13,60–32,00 s; první odpověď zahrnovala 14,97 s načítání.
Po zahřátí první text přicházel za 4,54–8,99 s. Ollama hlásila alokaci 6,40 GB a nulovou
VRAM. Všechny tři převody zachovaly očekávaný JSON i proměnné, ale převod pro mužského
mluvčího a ženského adresáta vrátil polštinu místo požadované češtiny (`target_language: cs`).
Zbývající dva převody byly významově odpovídající, první český použil méně přirozené
„že jsi se vrátil“. Rozhovor zachoval jméno kaktusu i ženský rod, správně přiznal nedostupnost
ovládání světla a použil mužský rod pro uživatele. První dvě promluvy překročily limit
dvou vět a čeština obsahovala chyby („se s tebou můžu povídat“, „k tvým domácím zařízení“).
Žádná odpověď nebyla uříznutá a model se uvolnil. Na tomto malém vzorku je lepší potvrzení
nedostupnosti akcí než u Gemmy 3 4B, ale spolehlivost českých převodů stále potvrzená není.
Protokol je `logs/local-llm-gemma4-12b-cpu.json`; souběh s hlasem nebyl měřen.

Cílené opakování pouze neúspěšné věty se změnou `target_language` z `cs` na `Czech`
vrátilo češtinu a zachovalo JSON i proměnné, ale obsahovalo chybný tvar „mělaš pravdu“.
Trvalo 30,13 s včetně 12,30 s opětovného načtení; model se potom uvolnil. Tento jednotlivý
pokus ukazuje citlivost na zápis jazyka, nikoli obecnou nápravu. Upravená sada je v
`test-output/local-llm-gemma4-language-name.json` a protokol v
`logs/local-llm-gemma4-12b-cpu-language-name.json`.

První běh s již přítomným `llama3:8b` (Q4_0) na CPU: šest odpovědí trvalo 6,87–23,03 s,
Ollama hlásila alokaci přibližně 5,32 GB a 0 B ve VRAM. Všechny tři převody zachovaly
proměnné a platný JSON; žádná odpověď nebyla uříznutá. Model si pamatoval jméno kaktusu,
ale chyboval v českém rodu, používal nepřirozené formulace a anglické slovo ve vtipu.
Tento malý vzorek tedy nepotvrdil vhodnost modelu pro automatickou přípravu českých hlášek.
Model se po testu prokazatelně uvolnil. Protokol je `logs/local-llm-llama3-8b-cpu.json`.

Stejná sada s uživatelem doplněným `qwen3.5:4b` (Q4_K_M, přemýšlení vypnuto) na CPU:
šest odpovědí trvalo 5,47–11,31 s; první text po zahřátí přicházel za 2,36–3,10 s.
Ollama hlásila alokaci 3,15 GB a nulovou VRAM. Všechny tři převody zachovaly JSON
i proměnné a žádná odpověď nebyla uříznutá. České překlady však chybovaly v rodu
i významu („Rád jsem tě viděla zpět“, „Byl jsi chybou!“). V rozhovoru model zachoval jméno
kaktusu, ale nejprve jím chybně oslovil uživatele; první odpověď překročila limit dvou vět.
Nedostupné ovládání světla přiznal správně. Model se po testu uvolnil. Výsledek ukazuje
nižší paměťové nároky, ale nepotvrzuje spolehlivost českých převodů ani osobnosti.
Protokol je `logs/local-llm-qwen3.5-4b-cpu.json`; srovnání rychlosti je pouze orientační
na malém vzorku s různě dlouhými odpověďmi, bez měření souběhu s hlasem.

Dodatečný pokus se třemi stejnými převody a podrobnější českou instrukcí včetně příkladů
nepřinesl spolehlivou nápravu: model směšoval tykání a vykání, vracel lomítkové varianty
rodu, nesprávně oslovil ženu mužským rodem a jednou vrátil jiné JSON schéma bez pole
`text`. Odpovědi trvaly 11,95–13,72 s a model se opět uvolnil. Jde o cílený pokus s nápovědou,
nikoli nezávislý test nových vět. Jeho sada je v `test-output/local-llm-qwen-cs-instructions.json`
a protokol v `logs/local-llm-qwen3.5-4b-cpu-cs-instructions.json`.

Technický podklad: [Ollama Chat API](https://docs.ollama.com/api/chat),
[údaje o načtených modelech](https://docs.ollama.com/api/ps).
Offline kontroly diagnostiky spustí
`.\.venv\Scripts\python.exe -m unittest tests.test_local_llm_probe -v`.

## Aktuální stav implementace

Stav k 25. listopadu 2026. Mika podporuje rozhovor přes ChatGPT nebo Ollamu, společné pracovní okno pro diktování a focení a volitelné monitorování limitů Codexu. K dispozici je také detekce přítomnosti, správa vlastních podstavců a volitelných hlasových komponent a obnovení po úspoře prostředků.

- Historie rozhovorů, zálohy, automatické souhrny se zdroji a výslovně spravované vzpomínky jsou implementované.
- Témata, dávkové třídění a souhrny na pozadí s limity pomocných dotazů, stránkovaná historie a ruční hromadná správa jsou implementované.
- Mazání zpráv a rozhovorů je měkké, zachovává přílohy; samostatné trvalé vyčištění ukazuje počet zpráv a vyžaduje potvrzení.
- Přesné místní povely fungují bez modelu; volitelné modelové nástroje rozpoznávají volné formulace událostí, hudby, tance a paměťových operací v běžném požadavku rozhovoru.
- Mapování emoji odpovědí lze upravovat včetně mimiky, vestavěných gest a nahraných animací VRMA; editor umožňuje náhled animace.
- Dostupné jsou profily osvětlení avatara, směrové stíny, jas, síla stínů a ovládání FPS. Prostorová prostředí zůstávají odložená.
- Dostupný je výběr hlasů Piper a XTTS, stahování modelů, průběžná řeč a oddělené české/anglické prostředky poslechových testů.
- Knihovna hlasových reakcí má sbalovací pojmenované skupiny, hromadný upload, náhled originálu a převodu, mazání a přiřazení událostem. Výběr respektuje pohlaví Miky a při chybějícím převodu použije originál.

Zbývající implementaci, nahlášené chyby a dohodnutá rozšíření eviduje [FUTURE_WORK.cs.md](FUTURE_WORK.cs.md).

## Zakonzervovaný experiment: obousměrné propojení s ChatGPT

Experiment uzavřen 17. listopadu 2026: uživatel potvrdil obousměrný rozhovor, místní hlas,
zachování kontextu, tanec při rozhovoru i použití Google Kalendáře připojeného pouze v ChatGPT.
Pro běžné používání se tato varianta nezavádí kvůli složitému prvotnímu nastavení a nutnosti
otevírat a aktivovat panel pluginu v příslušném rozhovoru. Prototyp a testy zůstávají zachované,
další rozvoj je odložený. Výsledky a reprodukční postup obsahuje [protokol experimentu](docs/CHATGPT_BRIDGE_PROBE.cs.md).

Běžnou Miku spouštěj přes `start.cmd` nebo `.\.venv\Scripts\python.exe -m mika.server --open`.
Používá dosavadní vlastní dotazy přes ChatGPT API se stávajícím přihlášením; plugin ani tunel nepotřebuje.
Experiment se zpřístupní pouze při výslovném použití `--chatgpt-bridge-probe`.
Občasné sdílení informací lze řešit ručním vložením zkontrolovaného přehledu z ChatGPT do paměti Miky.
V této variantě se automatická synchronizace ani převzetí historie neplánují.

## Struktura projektu

Python moduly aplikace jsou v `mika/`; server spustíte z kořene projektu příkazem `.\.venv\Scripts\python.exe -m mika.server --open` nebo pomocí `start.cmd`. `web/` obsahuje rozhraní prohlížeče, `data/` upravitelné obsahové prostředky, `scripts/` nástroje pro údržbu a diagnostiku a `tests/` automatické testy. Distribuční výchozí hodnoty zůstávají v `config.defaults.json`; uživatelská data v `.local/`.

Stránka rozhovoru a vyskakovací okna jsou v `web/index.html`. Při startu se obsah
`web/settings.html` vloží do dialogu Nastavení. Styly jsou v `web/styles/` a načítají se přímo bez kompilace.

Uložené výstupy testů a diagnostické logy patří do `logs/` v kořeni projektu. Git tento adresář ignoruje; ostatní testovací výstupy zůstávají v `test-output/`. Aplikace vypisuje provozní zprávy do konzole; přechody úsporného režimu navíc trvale zaznamenává do `logs/resource-saving.jsonl`.

## Desktopový prototyp: postavička na ploše

**Funkční vývojová varianta potvrzená uživatelem 19. listopadu 2026.** Po společném
vyzkoušení a následných opravách uživatel potvrdil, že postavička na ploše funguje
podle jeho očekávání. Tato varianta zůstává základem dalšího vývoje; ovládání ještě
potřebuje doladit. Potvrzení běžného použití není dokončením distribučního balíčku
ani úplným ověřením všech zařízení, monitorů a dlouhodobého provozu.

**Aktuální směr po dohodě z 19. listopadu 2026:** přednost má reálné používání,
doladění GUI a ovládání a hlavně celého nastavení. Další rozšiřování, včetně vnímání
oken a ikon na ploše, zůstává odložené; náměty eviduje FUTURE_WORK.cs.md.

První vývojová verze pro Windows používá Electron a současný Python backend. V připraveném projektu
spusť jednou `npm ci` a `npm run setup:desktop`, potom `start-desktop.cmd` nebo `npm run desktop`.
Spouštěč `start-desktop.cmd` předá start nekonzolovému Pythonu a ihned skončí; okno cmd může jen krátce probliknout. Mika zůstane běžet samostatně. Chyby spouštěče se zobrazí v dialogu a výstup desktopového procesu se ukládá do `logs/desktop-launcher.log`. Příkaz `npm run desktop` ponechává terminál pro vývojovou diagnostiku.
Samostatný krok `setup:desktop` stáhne připnutý Electron runtime. Nadále je potřeba připravené
Python prostředí podle běžného postupu instalace; nejde ještě o instalátor pro čistý počítač.
Před použitím ukonči běžnou Miku v prohlížeči i její server, aby současně neběželi dva asistenti
nad stejnými daty. Desktop používá současná nastavení, historii, modely a vlastní prostředky;
profil vloženého prohlížeče a oprávnění zařízení jsou samostatné. Desktopový obal podporuje
načtení pojmenovaných mikrofonů, kamer a zvukových výstupů pro hlavní místní stránku aplikace.
Po aktualizaci desktopové kontroly oprávnění je potřeba aplikaci úplně ukončit a znovu spustit.
Při výběru obalu dokumentace pywebview neuváděla podporu průhledného okna na Windows.

Kontrolu oprávnění ve skutečném Electronu spustí `node scripts/check_desktop_media.cjs`: používá
umělý mikrofon a kameru a ověřuje seznamy zařízení i otevření a uvolnění obou typů streamu.
Volba `--legacy` reprodukuje původní chybné zamítnutí seznamů. Volba `--hardware-list` pouze
načte počty skutečných zařízení bez otevření mikrofonního nebo kamerového streamu; výstup
případného uloženého protokolu patří do `logs/`.
Při vývojové zkoušce se načetlo 8 mikrofonních vstupů, 2 kamery a 10 zvukových výstupů.

- Horní tlačítko **Postavička na ploše** přepne stejné okno na průhlednou postavičku;
  **Okno** vrátí celé rozhraní. Stránka, rozhovor ani hlasové úlohy se při přepnutí nespouštějí znovu.
- Okno přesouvej za levou část horní lišty s názvem Mika. **Navrch** přepíná zobrazení nad ostatními
  okny, **Prokliky** propouštění kliknutí mimo geometrii postavy a ovládací prvky. Průhledné části
  textur uvnitř geometrie mohou kliknutí zachytit. Dvojkliky na postavu zůstávají dostupné;
  při zapnutých Proklicích je kamera zamčená. Vypnuté Prokliky odemknou stejné ovládání jako
  v běžném okně: levé tažení otáčí pohled, pravé jej posouvá a kolečko přibližuje či oddaluje.
  Přepnutí Prokliků samo záběr neresetuje; výchozí záběr postavičky je celotělový.
- Obrázkové pozadí, rám, podlaha, podstavec a vržený stín na ploše se v režimu postavičky
  dočasně skryjí. Po návratu se zachová původní nastavení. Stavová bublina a indikátor mikrofonu
  zůstávají zobrazené; lišta se v tomto prototypu automaticky neskrývá.
- Ikona u hodin nabízí návrat do hlavního okna, postavičku a ukončení. Minimalizace aplikaci
  neukončuje; k návratu lze použít dvojklik na ikonu. Křížek aplikaci i její vlastní backend ukončí.
- Backend používá volný místní port a záznam provozu v `logs/desktop.log`. Při zavření desktopu
  dostane požadavek na řádné ukončení včetně hlasových procesů. Další spuštění stejného desktopu
  aktivuje existující okno. Technický profil je v `.local/desktop-profile/`.

Velikost obou režimů lze měnit tažením za kteroukoli hranu nebo roh okna. Vlastní úchyty
zachovávají průhlednost a zůstávají aktivní i při zapnutých Proklicích. Nejmenší velikost je
360 × 240 bodů (nebo dostupná menší pracovní plocha); roztahování se omezuje na pracovní plochu
monitoru, na kterém začalo. Maximalizace zatím není zapnutá. Výchozí rozměry a volby jsou
v `config.defaults.json` pod `desktop`;
vlastní hodnoty patří do stejnojmenné sekce `.local/config.json`. Přepínače Navrch/Prokliky
platí do ukončení aplikace a nepřepisují uloženou konfiguraci. Světlé tlačítko se symbolem ✓ znamená zapnuto; neutrální tlačítko se symbolem ○ vypnuto. Popisek při najetí myší uvádí stav také slovy. Umístění oken se zachovává mezi
režimy během jednoho spuštění a omezuje na pracovní plochu dostupného monitoru.

Více monitorů a různá DPI, souběh s hrami a dlouhodobý hlasový provoz vyžadují další praktické
ověření. Instalační balíček, automatické aktualizace, automatický start a úplné ověření volitelných
hlasových instalací jsou stále budoucí práce. Samostatné webové spouštění přes `start.cmd` zůstává dostupné.

## Formátování kódu

Připnuté vývojové nástroje nainstaluj z kořene projektu:

```powershell
npm ci
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
```

`npm run format` formátuje vlastní JavaScript, HTML, CSS a Python projektu včetně skriptů a testů.
`npm run format:check` zkontroluje formátování bez změn souborů. Příkazy pro web a Python jsou dostupné
samostatně jako `format:web`, `format:web:check`, `format:python` a `format:python:check`.
Příkazy pro Python používají virtuální prostředí projektu ve Windows.

Prettier používá `.prettierrc.json`; Ruff používá `ruff.toml` a spouští se pouze jako formátovač. Oba cílí
na řádky o 100 znacích, s odsazením dvěma mezerami pro web a čtyřmi pro Python. Linter není nastavený.
Generované balíčky ve `web/vendor/`, externí prostředky, upravitelná obsahová data a místní uživatelská
data jsou vynechaná. Verze formátovačů jsou připnuté v `package-lock.json` a `requirements-dev.txt`.

Při běžných úpravách formátuj jen změněné soubory pomocí `npx prettier --write <files>` nebo
`.\.venv\Scripts\python.exe -m ruff format <files>`. Editory mohou stejné formátovače spouštět při
ukládání; `.editorconfig` poskytuje základní odsazení a konce řádků. Při přidávání kódu dodržuj `AGENTS.md`.

## Testy nahrávání a diagnostika

- **Nastavení → Mikrofon → Test nahrávání:** ruční záznam do 60 sekund, úroveň mikrofonu a indikace přebuzení, vzorová/referenční věta, přehrání a stažení WAV. Před nahráváním vypni trvalé naslouchání.
- **Nastavení → Přepis řeči na text (STT) → Test a porovnání přepisů:** přepis stejné nahrávky s různými modely, na CPU/GPU a s různým nastavením VAD; porovnání přepisů, času načítání modelu a přepisu, RTF a přibližné slovní chybovosti proti očekávanému textu; export výsledků do JSON. Poslední přijatá hlasová nahrávka je také dostupná pro přehrání, stažení WAV a porovnání po vypnutí naslouchání.
- **Nastavení → Analýza hudby → Diagnostika hudby:** úroveň vstupu, BPM, jistota/stav tempa, počítadla nástupů a snímků, délka analýzy, energie a frekvenční pásma. Ve stejné sekci zůstává ovládání spuštění a zastavení analýzy.
- **Bublina vlevo dole přes avatara:** aktuální stav avatara a poslední část těla zasažená dvojklikem. Spouštění animací dvojklikem nadále funguje.

Volba **Zapnout přepis řeči** zastaví po vypnutí naslouchání i ruční přepis, ukončí proces Whisperu a uvolní model z paměti. Po zapnutí se vybraný model znovu načte z disku, pokud je už stažený. Volba **Povolit přehrávání hlasu** při zapnutí připraví vybraný hlas. Vypnutí zastaví přehrávání i syntézu odpovědí, událostí a upozornění a uvolní model Piperu nebo XTTS z paměti. Volba **Automaticky přehrávat text odpovědi** ovládá jen automatické čtení odpovědí.

Diagnostika avatara je přímo v náhledu; ostatní diagnostika zůstává v Nastavení. Pro sledování avatara zavři Nastavení; analýza hudby pokračuje, dokud je stránka viditelná.

Zavření Nastavení odloží průběžné vykreslování diagnostiky hudby, úrovně mikrofonu, stavu hudebního pohybu avatara, úspory prostředků a přípravy hlasů do dalšího otevření okna. Uchovávají se pouze poslední čekající hodnoty. Skryté přehledy vzpomínek a shrnutí se neobnovují při událostech chatu. Nečinný měřák ručního mikrofonu přestane vzorkovat do otevření Nastavení; nahrávání nadále sbírá statistiky kvality zvuku. Analýza hudby, tanec, trvalé naslouchání, stahování a příprava hlasů pokračují nezávisle na těchto výpisech.

## Rychlost odezvy

Připojení mikrofonu v **Nastavení → Mikrofon → Test nahrávání** nebo zapnutí trvalého naslouchání spustí volitelné načítání vybraného
rozpoznávacího modelu na vybraném zařízení na pozadí. Používají se pouze již stažené váhy; chybějící model
stáhne až běžný požadavek na přepis. Načítání se překrývá s připojováním mikrofonu a mluvením.
Časný požadavek na přepis počká na stejný zámek modelu; přednačtení nemůže vyměnit model během rozpoznávání.
Přednačtení nevytváří úlohu přepisu ani nepřepisuje její výsledek. Model zůstává v paměti do ukončení serveru
nebo výběru jiného modelu/zařízení; samotné obnovení stránky jej neuvolní.

Dokončení přepisu se v obou režimech kontroluje každých 100 ms, příchozí text LLM během odpovídání každých 150 ms
(plus čas místního požadavku a vykreslení). Tím se zkracuje čekání na kontrolu bez změny přesnosti rozpoznávání či vybraného LLM.
Pauza ukončující otázku zůstává nastavitelná na 1–3 sekundy. Její zkrácení může rozdělit otázku při přirozené odmlce.
Poloha z prohlížeče může před odesláním čekat až 8 sekund; webové vyhledávání a volání nástrojů Home Assistant mohou
přidat další síťovou práci a práci modelu. Čas prvního textu a celé odpovědi LLM se zobrazuje odděleně od načítání a přepisu řeči.

Ověření: `python -m unittest tests.test_recognition_prepare tests.test_backend tests.test_stt_quality tests.test_languages`,
`node tests/test_recognition_prepare.cjs`, `node tests/test_listen_frontend.cjs`.

## Čeština a angličtina

V bloku **Jazyky** v Nastavení rozhovoru se samostatně volí jazyk
rozhraní a komunikace. Rozpoznávání řeči může používat jazyk komunikace, konkrétně
češtinu/angličtinu nebo automatickou detekci; pro krátké povely doporučujeme konkrétní jazyk.
Změna jazyka komunikace zastaví probíhající naslouchání a hlasovou frontu; naslouchání potom znovu zapni.

Každý jazyk si uchovává vlastní oslovení asistenta, startovací a ukončovací frázi,
hlas a povely animací. České hodnoty zůstávají zachované. Anglické výchozí fráze jsou
`Hello Mika` a `Goodbye Mika`, povely například `Mika bow` nebo `Mika wave`.
V editoru reakcí na události upravuješ povely právě zvoleného jazyka komunikace; vlastní názvy,
popisy, chaty a zadané texty se automaticky nepřekládají. Jazyk odpovědí řídí volba
komunikace, případný výslovný požadavek v otázce má přednost.

### Upravitelná znění a ICU šablony

Editory průpovídek, reakcí na události a odpovědí Jarvise zobrazují pouze aktuální
**Jazyk komunikace**. Přepnutí načte druhou uloženou verzi; vlastní texty ani prázdné
hodnoty se tím nepřepisují. Novou průpovídku lze uložit pouze v jednom jazyce. Prázdná
verze znamená ticho, bez převzetí textu z druhého jazyka.

Ukládají se dvě jazykové verze, nikoli samostatné sady podle pohlaví. Text může být
obyčejný nebo používat pojmenované ICU proměnné a vnořené `select`. Podporované rodové
proměnné jsou `assistantGender` a `userGender`; větve mají názvy `female`, `male` a
povinné `other`. Rod uživatele i asistenta má pouze mužskou a ženskou volbu.
Větev `other` je technická kopie větve `male`, nikoli třetí rod; shodné mužské
a ženské tvary se ukládají bez větvení. Další ICU typy jako `plural`, formátování čísel nebo
datumů zatím podporované nejsou. Proměnné `{assistant}` a `{user}` doplňují jména;
`{reminder}` doplňuje text splatné připomínky. Doslovné složené závorky lze uzavřít
do apostrofů, například `'{user}'`. Hodnoty proměnných se znovu nevyhodnocují jako šablony.

Například jednu odpověď lze zadat na jediný řádek:

```text
{assistantGender, select, female {Jsem připravená.} male {Jsem připravený.} other {Jsem připravený.}}
```

Pod polem se u rodové šablony zobrazuje výsledek podle aktuálního nastavení. Rod se
vyhodnocuje místně také při přehrávání, rozpoznávání povelů a sestavení jejich nápovědy.
Každá náhodně vybíraná alternativa patří na vlastní řádek, celá její ICU šablona na
jeden řádek. U spouštěcí fráze může mít šablona až 1000 znaků, ale každá vyhodnocená
rodová varianta musí obsahovat nejvýše 80 znaků a nesmí kolidovat s jinou událostí.

V bloku **Jazyky** tlačítko **Přegenerovat ostatní jazyky** použije uložené texty
aktuálního jazyka jako zdroj a vybraným modelem připraví druhý jazyk. Zahrnuje
spouštěcí fráze a odpovědi událostí, průpovídky, odpovědi Jarvise a jazykové oslovení
asistenta. Zdrojové texty zůstanou zachované; cílový jazyk se nahradí včetně ručních
úprav. Prázdný zdroj vyprázdní příslušný cíl. Rozepsanou průpovídku nejprve uložte
nebo zrušte. Pro češtinu model dodá pouze ženské a mužské tvary
asistenta i uživatele (čtyři kombinace). Aplikace z rozdílů sama sestaví ICU větvení; shodné tvary
sloučí do obyčejného textu. Jde pouze o formát odpovědi během převodu: v konfiguraci
zůstávají dvě jazykové šablony. Uživatel nemusí potřebné rodové varianty doplňovat ručně.

Před spuštěním je vidět počet zdrojových textů a znaků, za běhu postup a tlačítko
**Zrušit generování**, po běhu vykázaná spotřeba tokenů, pokud ji služba poskytla.
Požadavky používají stejný vybraný model jako rozhovor, dávky po nejvýše 25 textech, žádnou historii rozhovoru
ani nástroje. Syntaxe, identifikátory, počty alternativ, délky, proměnné a kolize
povelů se kontrolují před společným uložením. Jazykovou kvalitu je vhodné prohlédnout
v editoru. Chyba nebo zrušení ponechá uložené texty zachované; změna textů nebo
zdrojového jazyka během přípravy zabrání přepsání novějšího nastavení.

Odpovědi používají přísné datové schéma; pomocné mezivýstupy modelu se neslučují
s finálním výsledkem. Pokud dávka neprojde kontrolou formátu nebo proměnných, zopakuje
se pouze tato dávka, nejvýše jednou. Hotové dávky se průběžně ukládají odděleně do
`.local/message-translation-progress.json` a při dalším spuštění se znovu použijí,
pokud se nezmění sada textů a související nastavení, model ani pokyny. Funguje to i
po restartu. Rozpracované překlady nejsou aktivními texty aplikace; ty se nahradí až
společným uložením platné sady. Úspěšný převod pomocný soubor odstraní. Zrušení nebo
chyba ponechá aktivní texty zachované a uchová již hotovou práci pro další pokus.
Při navázání se zobrazuje počet znovu použitých položek a součet vykázané spotřeby
zahrnuje i předchozí pokusy této rozpracované sady.

Shodné spouštěcí fráze uvnitř jedné události se v cílovém jazyce sloučí; zdrojové
varianty zůstanou zachované. Stejný povel u různých událostí se nesmí uložit, ani
pokud koliduje pouze některá rodová větev. Takové povely se automaticky opravují
samostatným požadavkem na vybraný model s kontextem příslušných funkcí a ostatních povelů,
nejvýše ve dvou opravných kolech a nadále v dávkách po nejvýše 25 textech.
Ostatní připravené překlady se znovu nepřekládají. Opravné dotazy se započítávají
do vykázané spotřeby. Nevyřešená kolize zobrazí
dotčené události a ponechá původní data zachovaná.

Počítadlo měří zpracované zdrojové položky. Po jeho naplnění následuje samostatný
stav kontroly a ukládání, případně opravování kolizí; úspěch potvrzuje až hláška
o přegenerování ostatních jazyků. Při úspěchu se zobrazí také počet sloučených
shodných variant povelů, pokud nějaké vznikly.

**Obnovit předchozí texty** vrátí sadu před posledním úspěšným přegenerováním, i po
restartu aplikace. Záloha je v `.local/message-translation-backup.json`. Pokud byly
texty od přegenerování znovu upravené, obnovení je odmítnuto, aby úpravy nepřepsalo.
Přepnutí jazyka ani rodu samo nepřekládá; uložené šablony fungují bez modelu.
Instrukce pro převod jsou samostatně v `data/message-translation.json`.

**Ověřený stav k 22. listopadu 2026:** převod všech 119 položek s vybraným modelem
`gpt-6-luna` úspěšně proběhl a byl uložen do aktivní Miky. Výsledek byl zkontrolován
přes API i v `.local/config.json`; anglické zdroje zůstaly zachované a předchozí sada
je dostupná k obnově. Jarvisova věta nyní obsahuje ICU a při ženském rodě se vyhodnotí
„A jak bych to mohla udělat?“. Hotové jsou také kontroly dat, opravy kolizí povelů,
zpracování finální strukturované odpovědi a navázání na dokončené dávky po chybě.
Úspěšný běh použil 5 požadavků a 35 592 vykázaných tokenů; dva živé ověřovací
běhy dohromady 10 požadavků a 50 447 tokenů. Jde o naměřenou spotřebu konkrétní
sady, nikoli odhad dalších převodů nebo procenta limitu předplatného.
Strukturální kontroly nezaručují přirozenost, styl ani zachování významu všech
hlášek; výsledky je potřeba průběžně kontrolovat v editoru i při používání.

**Odstranění neutrálního rodu a automatiky, 22. listopadu 2026:** nastavení,
generování, výběr hlasových předloh i místní vyhodnocení používají jen muže a ženu.
Při načtení se uložené rodové šablony převedou bez LLM: zachovají se ženské i mužské
tvary, původní `other` nahradí kopie mužské větve a shodné tvary se sloučí.
Například `{userGender, select, female {Nesouhlas} male {Nesouhlas} other {Nesouhlaste}}`
se změní na `Nesouhlas`. Původní automatická nebo neutrální volba přejde u uživatele
na muže a u asistenta na ženu; již výslovně zvolený rod zůstane zachovaný.
Místní konfigurace byla převedena: 36 šablon upraveno, z toho 24 zjednodušeno
na prostý text. U všech položek byla ověřena shoda původních a nových výsledků
pro všechny čtyři kombinace rodů.
Originální konfigurace se před zápisem uloží do `.local/gender-migration-backups/`.
Prázdné hodnoty, jména a ostatní ruční úpravy se zachovají. Stará záloha překladů
zůstává dostupná; při obnově se její šablony rovněž převedou. Rozpracované dávky
ve starém formátu se znovu nepoužijí, protože se změnilo schéma i pokyny.
Převod byl ověřen cílenými Pythonovými regresními a HTTP testy a všemi 128
JavaScriptovými testovacími soubory. Nové živé generování ani hlasový poslech
nebyly součástí ověření této migrace.

Další hlasy včetně `en_US-lessac-medium` lze stáhnout přes knihovnu hlasů z oficiálního repozitáře
[Piper voices](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/lessac/medium).
Podmínky zdrojových hlasových dat uvádí
[model card hlasu Lessac](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/lessac/medium/MODEL_CARD).
Zvuk se nadále generuje znovu; neukládá se do historie.

Texty rozhraní jsou v `web/locales/cs.json` a `web/locales/en.json`.
Oba katalogy používají stejné anglické klíče (například `Languages` nebo
`Waiting for “{0}”.`); hodnoty obsahují překlad do daného jazyka. Kontextově odlišné
texty mají samostatné klíče, i když znějí v angličtině stejně. `{0}`, `{1}` označují
proměnné. Nové překlady odkazuj anglickým klíčem. Zdrojové popisky, chyby, komentáře
a instrukce modelu jsou anglicky. Starší české hlášky se stále dohledávají podle hodnot
českého katalogu, bez dalšího seznamu klíčů. České ukázky rozpoznávání, hlasové povely
a pravidla zkratek zůstávají jazykovými daty.
Překladová vrstva vynechává obsah zpráv, uživatelské názvy, hodnoty polí a přepisy.

## Záloha zdrojového kódu v Gitu

Repozitář obsahuje zdrojové soubory, testy, dokumentaci a připravené webové balíčky včetně záložní postavy.
Místní přihlášení, nastavení, rozhovory, přílohy a vlastní avatary v `.local/` se do Gitu nepřidávají.
Vynechané jsou také `.venv/`, `node_modules/`, stažené `models/`, dočasné výstupy a soubory `.env`.
Pro nastavení a rozhovory používej samostatné datové zálohy popsané níže; pro zálohu mimo počítač
zkopíruj denní ZIP i složku `backups/objects/` na jiné úložiště. Přihlášení v nich není zahrnuté.

Po dalších úpravách lze uložit novou verzi kódu těmito příkazy z adresáře projektu:

```powershell
git status
git add .
git commit -m "Popis provedených změn"
git push
```

`git status` ukáže změny, `commit` uloží místní verzi a `push` ji odešle do nastaveného soukromého repozitáře.
Předchozí commity zůstávají v historii. Na jiném počítači nejprve repozitář stáhni přes `git clone`
do nového adresáře a pokračuj instalací níže. Hotové webové balíčky jsou součástí repozitáře;
Node.js je potřeba jen pro jejich změny a JavaScriptové testy.

## Diagnostika místních nástrojů (příprava Home Assistanta)

Spusť z kořene projektu:

```powershell
.\.venv\Scripts\python.exe scripts/check_local_tools.py --live
```

Diagnostika využije uložené připojení **Sign in with ChatGPT** a limity předplatného pro nejvýše tři
syntetické požadavky. Vybere uložený `chatModel`, nebo první dostupný model, pokud výběr není uložený;
`--model MODEL_ID` jej přepíše. Před spuštěním dokonči aktivní odpověď Miky. Přihlašovací údaje využívají
stávající ochranu Windows a běžnou obnovu tokenu; nikdy se nevypisují.

Ověří skutečné volání zkušebního teploměru ve jmenném prostoru, zkontroluje název nástroje a prázdné argumenty,
vrátí syntetickou teplotu a nově vygenerované náhodné potvrzení a ověří obě hodnoty v odpovědi modelu.
Zkontroluje také obecnou otázku bez nástroje. Neznámé nástroje, neúplné odpovědi a vymyšlený úspěch znamenají
neúspěch diagnostiky. Vypisuje se pouze model a výsledky kontrol. Neodesílá se historie rozhovorů, profil,
přílohy ani údaje HA; neukládá se rozhovor a nemění se nastavení.

Úspěch potvrzuje vykonávání funkčních nástrojů pro testovaný účet/model, nikoli skutečné připojení k HA.
Místní MCP integrace popsaná níže využívá tento mechanismus funkcí vykonávaných aplikací.

Tento způsob přihlášení podporuje funkční/vlastní nástroje ve jmenných prostorech, ale ne hostované MCP/konektory:
[oficiální omezení](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations).
Testy bez sítě: `python -m unittest tests.test_local_tools_probe -v`.
Živé ověření 7. listopadu 2026 s `gpt-6.1-sol`: všechny tři kontroly prošly; HA nebyl kontaktován.

## Google Kalendář a Úkoly přes Google Personal Mode

V **Nastavení → Integrace → Google Kalendář a Úkoly** otevři **Google Personal Mode**.
V Googlu zvol vlastní osobní projekt, vytvoř klienta typu **Desktop app** a stáhni jeho JSON.
V Mice soubor vyber, klikni **Připojit Google účet** a odkazem **Přihlásit se přes Google**
otevři prohlížeč. Potvrď čtení kalendářů, jejich událostí a úkolů. [Postup Googlu](https://developers.google.com/workspace/guides/workspace-cli#quick_setup_personal_mode)

Tlačítko **Ověřit přístup ke Googlu** načte dostupné kalendáře a seznamy úkolů. Zaškrtni zdroje,
které má Mika používat, a klikni na **Uložit výběr zdrojů Google**. Prázdný výběr znamená, že
žádný zdroj není vybraný. Po novém připojení účtu vyber zdroje znovu.
Pokud Google přístup odmítne, zkontroluj povolení Google Calendar API a Google Tasks API
v osobním projektu. Mika ukládá konfiguraci klienta a obnovovací token šifrovaně pro aktuálního
uživatele Windows. **Odpojit Google účet** odstraní místní token a požádá Google o odebrání
přístupu. Konfigurace klienta zůstane pro příští připojení.

**Interval aktualizace kalendáře** lze nastavit na 30 sekund nebo 1, 5, 10, 30 či 60 minut.
Výchozí je jedna minuta. Mika načte kalendáře také při startu backendu a po změně výběru.
Rozbalovací blok **Nadcházející události Google** při otevření načte události z vybraných
kalendářů na následujících 29 dní. Ukazuje začátek a název i u celodenních událostí a událostí
bez upozornění.
Pro časované události převezme předstihy události nebo výchozí předstihy kalendáře. Upozornění
doručuje stejně jako místní připomínky, hlasem při otevřené stránce nebo jako oznámení Windows
podle stávajícího nastavení. Při výpadku čtení počká na další úspěšné načtení kalendáře.
Pokud mezitím uplynulo několik předstihů, připomene poslední z nich, dokud událost nezačala.
Předstih nula se doručuje při začátku události s tolerancí jedné minuty.

Klient umí načíst nedokončené úkoly s termínem na dnešek nebo po termínu.
Denní přehled včetně celodenních událostí a upozornění na úkoly jsou v přípravě.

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

## Home Assistant přes místní MCP

Mika obsahuje místního MCP klienta pro Streamable HTTP. Model vybírá domácí nástroje při běžném psaném
i hlasovém rozhovoru; zvláštní fráze ani domácí režim nejsou potřeba. Obecné otázky může zodpovědět bez
nástrojů. Není potřeba plugin ChatGPT, veřejná adresa HA, tunel OpenAI ani samostatný API klíč OpenAI.
Počítač s Mikou musí dosáhnout na HA po LAN nebo přes Tailscale. Rozpoznávání i syntéza řeči zůstávají místní.
U ChatGPT zpracovává definice nástrojů, argumenty a vrácené údaje domácnosti OpenAI. U místního modelu
Ollamy se tato data zpracovávají místně. V obou případech se používá stejné připojení v nastavení
**Home Assistant**. V Ollamě vyber místní model, u kterého `ollama show <model>` uvádí schopnost `tools`.

1. V HA zapni oficiální integraci **Model Context Protocol** a zpřístupni požadovaná zařízení pro Assist.
2. V uživatelském profilu HA vytvoř **dlouhodobý přístupový token** uživatele s přístupem k těmto zařízením.
3. Po aktualizaci závislostí (`.\.venv\Scripts\python.exe -m pip install -r requirements.txt`) restartuj Miku,
   obnov stránku a v rozhovoru otevři **Nastavení → Home Assistant**.
   Zadej skutečnou základní adresu HA (včetně portu, pokud je potřeba) a token.
4. Zaškrtni **Povolit nástroje Home Assistanta v rozhovorech**, potom **Uložit připojení** a **Ověřit připojení**.
   Ověření inicializuje MCP a načte nástroje; neovládá zařízení. Před dalším ověřením ulož případné úpravy.
5. Nejdřív se zeptej na teplotu, potom vyzkoušej jedno světlo a navazující „Ztlum ho na polovinu“.
   Skutečné možnosti závisejí na nástrojích a zařízeních zpřístupněných v HA. U nejasného požadavku se má model doptat.

Adresa se upraví na `/api/mcp/assist`; širší správcovské sady nástrojů zde nejsou podporované.
HA musí toto rozhraní podporovat. Přihlášení používá bearer token, nikoli OAuth. Podporované jsou HTTP odpovědi
JSON a SSE, hlavičky relace, vyjednání protokolu a stránkované seznamy nástrojů. Starší rozhraní HTTP+SSE
podporované není. Token je uložený v `.local/home-assistant.dpapi`, chráněný pro aktuálního uživatele Windows,
vynechaný ze záloh aplikace i Gitu a nikdy se nevrací prohlížeči ani modelu. Prázdné pole tokenu ponechá uložený
token; změna adresy vyžaduje nový token. Odstranění připojení smaže uložený soubor.
Po obnově zálohy dat nebo přesunu na jiný počítač nastav připojení znovu.

Nastavení platí od další otázky. Domácí povely se mohou provádět okamžitě, včetně povelů automaticky odeslaných
hlasovým režimem. **Zastavit vše** zabrání dalším voláním nástrojů, ale nevrátí již odeslanou akci.
Neúspěšná či přerušená akce mohla proběhnout: před opakováním ověř zařízení.
Klient neúspěšné akce neopakuje. Kontroluje názvy nástrojů i argumenty podle JSON Schema, omezuje každou
odpověď na šest kol modelu a dvanáct volání a odmítá přesměrování. Pokud selže načtení nástrojů, běžný rozhovor
zůstává dostupný a model dostane informaci o nedostupnosti domácnosti.

MCP relace a katalogy nástrojů se připravují na pozadí při startu serveru a po uložení nebo ověření nastavení
připojení. Otázky používají připravenou relaci bez čekání na načtení nástrojů. Dokud se připojení připravuje nebo
není dostupné, běžný chat pokračuje ihned s informací o nedostupných nástrojích domácnosti;
domácí povely se neřadí do fronty k pozdějšímu provedení. Po připravení připojení se zeptej znovu.
Katalogy se po pěti minutách obnoví na pozadí s příchodem další otázky. Po neúspěšném načtení je před dalším
pokusem pětisekundová prodleva; další otázka spustí nový pokus na pozadí. Změna připojení zahodí uloženou relaci.
Neúspěšný požadavek zahodí svou relaci bez opakování akce zařízení. Uložení nebo ověření připojení vynutí nové
načtení nástrojů na pozadí. Stavy zařízení ani výsledky nástrojů se do mezipaměti neukládají.

U ChatGPT se při dostupných domácích nástrojích text, který model výslovně označí jako `final_answer`, předává průběžně,
pokud dané kolo modelu již nepožádalo o domácí nástroj. Průběžné zprávy `commentary` se nezobrazují
ani neukládají do výsledné odpovědi. Text kola s nástroji zůstává zadržený, dokud nástroje neskončí a model
nevytvoří finální odpověď. U modelů bez označení fáze zprávy zůstává původní zadržování textu. Přerušení a
kontrola úspěšného dokončení nadále platí; domácí volání příchozí po průběžně předaném finálním textu se odmítne bez provedení.

Chyby čtecích dotazů se vracejí modelu, aby mohl vysvětlit chybějící entitu nebo opravit filtr;
chyby nástrojů měnících zařízení nadále ukončí odpověď bez opakování. Pokud chybí průběžné textové úseky,
u ChatGPT se přijímají i dokončené položky zpráv a koncové textové události. Prázdná odpověď ChatGPT dovoluje jedno omezené
pokračování; po provedení domácího nástroje toto pokračování zakáže nástroje a pouze sestaví konečnou odpověď.

Místní model Ollama s podporou nástrojů nejdřív vybere první nástroj ze společné nabídky
Home Assistanta a dostupných akcí Miky. Pro výběr dostane aktuální otázku a krátký kontext.
U světel v místnosti vyplní název místnosti v základním tvaru do `area` a typ `light` do `domain`.
Ollama při dostupných nástrojích předává text až po dokončení kola bez volání nástrojů.
Průvodní text nástroje se nepřečte jako dokončená akce. Výměny nástrojů a uvažování zůstávají pouze
v rámci aktuální odpovědi a do historie se ukládá konečná odpověď. Navazující otázky využívají tento
text rozhovoru a mohou znovu zjistit aktuální stav domácnosti.

Ověření: `python -m unittest tests.test_home_assistant -v` a `node tests/test_home_assistant_ui.cjs`.
Automatické testy používají místní simulovaný MCP server; skutečné připojení k HA ještě vyžaduje adresu/token uživatele.
Produkční cyklus nástrojů byl 7. listopadu 2026 ověřen také skutečným modelem `gpt-6.1-sol`
a místním SSE MCP simulátorem: prošel právě jeden povel simulovanému světlu i konečná odpověď, bez kontaktování HA.
[Oficiální dokumentace HA MCP](https://www.home-assistant.io/integrations/mcp_server/).

## Spuštění

Na jednom portu může běžet pouze jedna instance serveru. Před spuštěním nové verze ukonči starý server pomocí Ctrl+C; jinak může prohlížeč načíst nové soubory stránky, ale staré nastavení z paměti běžícího procesu. Obsazený port se při startu odmítne ještě před načtením úložiště.

1. Při první instalaci spusť `setup.cmd` (Python 3.13 a internet). Základ instaluje Piper s českým ženským hlasem Kasandra a anglickým ženským hlasem Amy (oba medium); neinstaluje STT, XTTS ani CosyVoice.
2. Spusť `start.cmd`. Otevře se http://127.0.0.1:8765/.
3. Pro hlasový vstup nainstaluj STT v **Nastavení → Hlasové komponenty**. Při první instalaci lze alternativně spustit `setup_stt.cmd` a restartovat Miku. Povol mikrofon v Edge / Chrome, vyber headset a klikni **Připojit mikrofon**. Psaný rozhovor a řeč Piperu fungují bez STT.

Knihovny STT se instalují samostatně do `.local/stt-venv` ze `scripts/stt-requirements.txt`.
První přepis stáhne zvolený model Whisper do stávající cache `models/huggingface`;
offline použití vyžaduje toto úvodní stažení. Po neúspěšné instalaci lze `setup_stt.cmd` spustit znovu.
Komponenty lze nyní instalovat, opravovat a odinstalovat také v **Nastavení → Hlasové komponenty**; podrobnosti jsou níže.
Sekce `recognitionRuntime` v `.local/config.json` přepisuje `config.defaults.json`: `pythonPath` vybírá
interpret STT a `allowLegacyEnvironment` má výchozí hodnotu `true`, aby zachoval starší instalace s
Whisperem v `.venv`. Hodnota `false` vyžaduje samostatné prostředí; explicitně prázdné `pythonPath`
vypíná STT bez náhradního prostředí. Stávající prostředí, modely, nastavení i uložené zvuky zůstávají
zachované. Aktualizace `requirements.txt` neodinstaluje staré balíčky STT ani neuvolní jejich místo.

### Správa volitelných hlasových komponent

V **Nastavení → Hlasové komponenty** jsou samostatné karty pro Whisper STT, XTTS a převod zvuků CosyVoice. Zobrazují přítomnost prostředí a modelů, orientační velikost stažení a instalace, požadované volné místo a skutečně obsazené místo prostředí a zachovaných modelů. Odhady jsou rezervy pro plánování, nikoli přesně změřené kompletní instalace všech volitelných enginů; katalog je v `data/components.json`. Pevné odkazy se při měření obsazeného místa počítají jednou v každé složce. Sdílení s další mezipamětí může snížit prostor skutečně uvolněný odinstalací. Velikosti se měří na pozadí při prvním otevření, po operaci a po ručním obnovení. CosyVoice navíc uvádí místo pomocných souborů a cache nad rámec prostředí: od společně obsazeného místa odečítá prostředí, takže sdílené pevné odkazy nezapočítává znovu. Sdílená pip cache nových instalací je v `.local/component-cache/pip` a zůstává zachovaná.

**Nainstalovat komponentu** nebo **Opravit nebo opakovat instalaci** spustí jednu operaci na pozadí. Rozhraní průběžně zobrazuje kroky a výstup instalátoru, u ověřovaného stahování modelu XTTS také počet stažených bajtů. Pokud instalátor přesné bajty nehlásí, indikátor zůstává neurčitý. Úplný protokol je v `logs/component-*.log`; stav poslední operace v `.local/component-operation.json` umožní po restartu upozornit na přerušení a nabídnout opakování. Instalace STT z aplikace zahrnuje výchozí model Whisper; samostatný `setup_stt.cmd` dál instaluje pouze prostředí. Před instalací se kontroluje volné místo. Souběžné hlasové zpracování, příprava zvuků nebo stahování modelů zabrání změně prostředí; psaný rozhovor zůstává dostupný.

**Odinstalovat prostředí** odstraňuje pouze výchozí spravované `.local/stt-venv`, `.local/xtts-venv` nebo `.local/cosyvoice/venv`. Zachová modely, zdroje a cache CosyVoice, nahrané originály i hotové zvukové varianty a vlastní výběr hlasu. Komponentu současně vypne přes `componentManagement.disabled` v `.local/config.json`; úspěšná instalace ji opět zapne. Tím se zabrání okamžitému automatickému stažení odstraněného XTTS nebo návratu k původnímu STT v `.venv`. Výchozí prázdný seznam je v `config.defaults.json`; explicitní prázdná hodnota se nepřepisuje. Hlavní `.venv`, vlastní cesty, sdílená prostředí a adresářové odkazy se tímto ovládáním nemažou. CosyVoice zde slouží k převodu zvuků; běžné TTS tím není zpřístupněno.

**Stav ověření:** správa komponent je implementovaná a automatické testy pokrývají HTTP ochrany, průběh a chyby, opakování, souběh operací, zachování zvuků a nastavení i zákaz automatické reinstalace odinstalovaného XTTS. Samostatně je ověřený čistý základ a syntéza oběma hlasy, viz měření níže. Úplné nové instalace všech volitelných enginů, ruční vizuální kontrola a provoz po instalaci na čistém počítači dosud ověřené nejsou. Zbývající práci eviduje [FUTURE_WORK.cs.md](FUTURE_WORK.cs.md).

### Velikost čistého základu

Dne 17. listopadu 2026 byla vytvořena oddělená čistá instalace na Windows s Pythonem 3.13.7, bez STT/XTTS/CosyVoice, stažených kamerových komponent, experimentálních dat a osobních nastavení či historie. Import serveru a skutečná syntéza oběma hlasy prošly bez volitelných enginů.

| Část | Velikost souborů | Obsazené místo |
|---|---:|---:|
| Prostředí Pythonu `.venv` | 177,72 MiB | 184,02 MiB |
| Kasandra medium a Amy medium | 120,87 MiB | 120,88 MiB |
| Celý měřený základ včetně aplikace | **313,07 MiB** | **319,83 MiB** |
| Hostitelská instalace Pythonu, započtená samostatně | 145,10 MiB | 153,60 MiB |

Součet souborů základu a použitého hostitelského Pythonu je **458,17 MiB**. Virtuální prostředí závisí na tomto Pythonu: nejde o hotový samostatný instalátor ani měření desktopového obalu nebo instalaci na čistém počítači. Alokace je měřena přes Windows `FileStandardInfo`, se zohledněním pevných odkazů uvnitř jednotlivých složek; součty různých složek neodečítají případné sdílení mezi nimi. Přesné hodnoty a verze skutečně nainstalovaných závislostí eviduje [záznam měření](docs/base-install-measurement.json). Měření lze zopakovat příkazem `.\.venv\Scripts\python.exe -m scripts.measure_base_install --directory test-output/clean-base-new`; cílová složka musí být nová, stažení vyžaduje internet. Výstupy jsou v `test-output/`, protokoly v `logs/`.

Knihovny jsou v `.venv`, modely v `models`. Instalátor nemění globální Python ani ovladač NVIDIA.
V tomto pracovním prostředí už jsou knihovny i model turbo připravené; můžeš rovnou spustit `start.cmd`.
Server naslouchá pouze na tomto počítači; telefon zatím není podporován.
Server ukonči Ctrl+C v jeho okně. Není nutné instalovat Ollama, Piper, FFmpeg ani avatara.

## Rozhovor s velkým avatarem a společná nastavení

Osvětlení lze přepínat v **Nastavení → Avatar → Styl osvětlení**. Profil **Ploché** přesně zachovává dosavadní světla, **Prostorovější** používá slabší celkové osvětlení, boční hlavní světlo a jemné světlo zezadu. Volba se ukládá na serveru. Profily jsou v `settings.avatarLightingProfiles` v `config.defaults.json` (identifikátory, přeložené názvy a světla); uživatelská konfigurace `.local/config.json` je přepisuje přes `values.avatarLightingProfiles` a profil vybírá přes `values.avatarLightingStyle`. Seznam nahrazuje výchozí hodnoty i při explicitním prázdném seznamu; nedostupný profil nevytvoří světla. Po úpravě konfigurace restartujte server a obnovte stránku. Profil Prostorovější má celkové světlo 1, hlavní světlo 2,2 a zadní světlo 0,65. Select **Vržené stíny** nabízí **Žádné / Zleva / Zprava**. Zleva a Zprava určují stranu zdroje světla vzhledem k obrazovce (stín dopadá opačně), a to i při otáčení pohledu. Zapínají stíny mezi částmi těla a na průhlednou podložku pod chodidly. Volba `avatarShadows` (`none` / `left` / `right`) se ukládá na serveru, výchozí hodnota je `none`. Stín počítá první směrové světlo profilu; mapa má výchozí rozlišení 4096 × 4096 (omezené možnostmi grafiky) a prostor stínů se přizpůsobí modelu. Průhledné materiály bez alfa výřezu nevrhají stíny, aby nevznikaly neprůhledné siluety. Při zapnutí stínů se u povrchových MToon materiálů zesílí kontrast stínových barev. Globální posuvník **Síla stínů** (0–100 %, výchozí 55 %) společně ovládá kontrast na těle, sílu vrženého stínu a krytí stínu pod nohama; při 0 % jsou tyto stíny potlačené a původní stínové barvy zachované. Globální posuvník **Jas osvětlení** (25–200 %, výchozí 100 %) násobí intenzity všech světel vybraného profilu a zachovává jejich poměr. Oba posuvníky reagují okamžitě a ukládají se na serveru, bez nastavení podle avatara. Hodnoty 100 % jasu a 55 % síly stínů zachovávají dosavadní vzhled. Jas se ukládá jako `avatarLightingBrightness` (0,25–2), síla jako `avatarShadowContrast` (0–1). Parametr `settings.avatarShadowContrast` má výchozí hodnotu 0,55 (rozsah 0–1; 0 zachovává původní barvy); uživatelské přepsání je `values.avatarShadowContrast` v `.local/config.json`. Úprava ovlivňuje i běžné toonové stínování, nejen vržené stíny. Vypnutí stínů obnoví původní barvy, obrysy a ostatní materiály se neupravují. Stíny mohou zvýšit grafickou zátěž; vzhled vyžaduje vizuální posouzení na jednotlivých modelech.

- Jediná obrazovka rozhovoru je na http://127.0.0.1:8765/. Staré odkazy `/conversation` přesměrují na `/` se zachováním parametrů dotazu. Načítací obrazovka s drobnou animací zakryje úvodní HTML, dokud se nedokončí inicializace nastavení, ovládání a avatara. Při chybě startu zobrazí zprávu a tlačítko pro opětovné načtení.
- Samostatná stránka Laboratoř byla odstraněna. Všechny testy nahrávání, porovnání přepisů a diagnostika jsou dostupné v Nastavení.
- Na nové obrazovce otevři **Nastavení**, zkontroluj připojení ChatGPT a mikrofon. Zapni podle potřeby **Automaticky odesílat hlasové otázky** a **Automaticky přehrávat text odpovědi**. Naslouchání se spouští samostatně tlačítkem; samotné otevření stránky je nezapne.
- V **Nastavení → Avatar** najdeš modely, záběr a reset pozice. **Avatar - animace** obsahuje pohyby, sledování kamery, výrazy, zastavení tance a knihovnu animací. Spouštěče se přiřazují v **Reakcích na události**. Režim a viditelnost vybereš v **Nastavení aplikace → Zobrazení**.
- **Zastavit vše** vypne naslouchání, zastaví hlas a požádá o přerušení rozpracované odpovědi. Textovou otázku lze odeslat tlačítkem nebo Ctrl+Enter.
- **Miko, stop** (systémová událost **Zastavit akce**) zruší generování odpovědi, dotazy ve frontě, řeč a animace mimo hudbu. Hlasové naslouchání, analýza hudby a tanec na hudbu zůstanou aktivní. Pokud je mikrofon během odpovědí pozastavený, použijte psaný povel nebo zapněte naslouchání během řeči. Povel pro rozloučení zůstává samostatný.

Automatické odesílání a hledání na webu nastavíš v **Nastavení → AI model a chat (LLM)**, předčítání v **Nastavení → Hlas odpovědi (TTS)**.
Společný stav naslouchání, chatu a hlasu i aktuální oslovení jsou v horní liště. Ikony v této liště ovládají naslouchání, oznámení, postranní panely, nastavení a nápovědu. Ikona chatu zobrazí nebo skryje oba postranní panely najednou. V úzkém okně je nahoře prostřední panel s vizualizací, pod ním levý panel a nakonec chat.
Přehrávač a stažení právě přehrávaného WAV úseku se zobrazují uvnitř příslušné odpovědi.
U každé odpovědi je také **Přehrát odpověď**: místně znovu vytvoří hlas celého textu a výslovně nahradí dosavadní přehrávání.
Toto tlačítko funguje i pro uložené odpovědi po restartu; hlasové soubory se trvale nearchivují.
Automatické čtení více odpovědí dál dodržuje pořadí všech jejich vět. Překreslování chatu ponechává aktivní přehrávač připojený k odpovědi.

Obě obrazovky ukládají společné nastavení na server do `.local/config.json`.

Distribuční výchozí hodnoty jsou v [`config.defaults.json`](config.defaults.json), který je součástí repozitáře v jeho kořeni. Jeho úpravou lze změnit defaulty bez zásahu do Pythonu, JavaScriptu nebo nového sestavení balíčku avatara; poté restartujte server a znovu načtěte stránku. `settings` obsahuje všechny společné předvolby, jazykové profily a pravidla vestavěných animací; `device` předvolby konkrétního prohlížeče; `animationRules` defaulty nahraných animací; `server.port` výchozí port (parametr `--port` má přednost); `homeAssistant` počáteční volby připojení. Do distribuovaného souboru nikdy nevkládejte přístupové tokeny: použijte formulář chráněného připojení Home Assistant.

Uložené hodnoty v `.local/config.json` (u předvoleb zařízení v úložišti prohlížeče) mají přednost. Default se použije jen pro chybějící klíč; `false`, `0`, prázdný text i prázdné pole zůstávají explicitní uživatelskou hodnotou. Vnořené objekty přebírají chybějící položky, pole nahrazují celé výchozí pole. Při prvním spuštění se defaulty nekopírují do uživatelské konfigurace, takže jejich pozdější změna platí i pro existující instalace všude, kde předvolba nebyla uložená. Pro obnovení dědění odstraňte příslušný klíč z uložené konfigurace při vypnutém serveru. Dosavadní uložené předvolby zůstávají zachované. Soubor defaultů musí zůstat úplný a platný; při chybějícím nebo neplatném souboru se ohlásí chyba místo tichého použití hodnot z kódu. Nahrávání, zachytávání hudby a přihlášení jsou akce relace a obnovení předvoleb je nikdy automaticky nespouští. Naslouchání se automaticky spouští pouze při zapnuté předvolbě spuštění.

V **Nastavení → Mikrofon** tlačítko **Načíst mikrofony** krátce požádá o přístup k mikrofonu, aby se zobrazily názvy zařízení, a poté dočasný vstup uvolní. Pokud se prohlížeč zeptá, povolte přístup. Seznam se obnovuje také při změně zařízení a připojení naslouchání; dostupný uložený výběr zůstává zachovaný. Načtení názvů nezapíná naslouchání.

V **Nastavení → Mikrofon** zapněte **Automaticky zapnout naslouchání při spuštění**, aby se aplikace při otevření stránky pokusila zapnout trvalé naslouchání. Volba je ve výchozím stavu vypnutá. Pokud spuštění zabrání oprávnění nebo zvuková omezení prohlížeče, použijte horní tlačítko naslouchání.

Každé úspěšné zapnutí naslouchání, včetně automatického spuštění, ručního opětovného zapnutí a obnovení po úspoře prostředků, čeká na oslovenou otázku nebo výslovnou zahajovací frázi. Zapnutí mikrofonu nikdy samo neotevře rozhovor bez oslovení ani nespustí uvítací událost. Dříve uložená volba automatického zahájení hovoru se odstraní při načtení konfigurace serverem.


Provozní předvolby lze upravovat v **Konverzace, ukládání a výkon**, v Nastavení konverzace.
Kontext a počet záloh jsou vidět rovnou; přehrávání hlasu, čekání na síť, poloha prohlížeče a přílohy jsou v rozbalovacích skupinách.
Změny se automaticky ukládají jako jednotlivá přepsání pod `values` v `.local/config.json`; neupravené volby dál přebírají `settings` ze souboru `config.defaults.json`.
Po aktualizaci jednou restartujte server a obnovte stránku. Další změny v rozhraní restart nevyžadují; platí pro nové požadavky a délka hlasového úseku se převezme při zahájení odpovědi.

| Nastavení | Výchozí hodnota | Povolený rozsah |
| --- | --- | --- |
| `contextMaxMessages` · Předchozí zprávy odesílané modelu | 48 | 0–2000 |
| `contextMaxChars` · Znaky předchozí konverzace | 100000 | 0–2000000 |
| `backupRetentionCount` · Počet uchovávaných dat záloh | 7 | 1–365 |
| `speechLeadInMs` · Ticho před každým hlasovým úsekem (ms) | 125 | 0–2000 |
| `speechChunkChars` · Délka dlouhého hlasového úseku (znaky) | 320 | 80–4000 |
| `speechClauseMinChars` · Minimální délka části souvětí pro čtení (znaky) | 24 | 0–4000 |
| `speechBufferTotal` · Celkový počet připravených hlasových úseků | 8 | 1–32 |
| `speechBufferPerAnswer` · Čekající hlasové úseky na odpověď | 2 | 1–16 |
| `chatTimeoutSeconds` · Čekání na data odpovědi chatu (sekundy) | 120 | 5–600 |
| `homeTimeoutSeconds` · Čekání na požadavek Home Assistant (sekundy) | 20 | 1–120 |
| `locationHighAccuracy` · Požadovat vysokou přesnost polohy | true | true / false |
| `locationTimeoutMs` · Čekání na určení polohy (ms) | 8000 | 1000–60000 |
| `locationMaxAgeMs` · Maximální stáří uložené polohy (ms) | 30000 | 0–3600000 |
| `attachmentMaxFiles` · Soubory na otázku | 4 | 1–16 |
| `attachmentMaxFileMiB` · Maximální velikost souboru (MiB) | 5 | 1–20 |
| `attachmentMaxTotalMiB` · Celková velikost souborů na otázku (MiB) | 10 | 1–50 |
| `attachmentMaxTextChars` · Extrahovaný text na soubor (znaky) | 60000 | 1–500000 |
| `attachmentMaxTotalTextChars` · Extrahovaný text na otázku (znaky) | 100000 | 1–1000000 |
| `contextAttachmentMiB` · Velikost příloh v kontextu konverzace (MiB) | 20 | 1–100 |
| `contextAttachmentTextChars` · Text příloh v kontextu konverzace (znaky) | 100000 | 1–2000000 |

Kontext obsahuje celé dvojice otázka/odpověď; nula u kteréhokoli limitu historie odešle jen aktuální otázku. Archiv se tím nemaže.
Snížení počtu záloh odstraní starší data záloh při příští úspěšné záloze, včetně zálohy vyvolané uložením nastavení.
Celková zásoba hlasu zahrnuje i právě přehrávaný úsek, počet na odpověď jen čekající úseky. Změna těchto voleb neupravuje existující PCM.
Čekání chatu omezuje dobu bez příchozích dat. Dokud data průběžně přicházejí, odpověď může trvat déle. Pokud Ollama v nastaveném čase nepošle data, Mika zavře spojení a zruší rozpracovaný požadavek. Akce Home Assistant se po vypršení čekání neopakují.
Nastavení polohy platí pro požadavky prohlížeče; nadále vyžaduje oprávnění k poloze a souřadnice se neukládají.
Limity příloh na soubor se musí vejít do limitů na otázku a ty do limitů kontextu; stejná validace běží v rozhraní i na serveru.
Rozpočet příloh v kontextu zahrnuje i soubory starších ponechaných zpráv. Při překročení zkraťte historii nebo začněte další konverzaci.
Ochranné stropy zůstávají pevné v `runtime_options.py`; změna předvoleb neobchází kontrolu formátu souborů ani limity služby/modelu. Velikosti jsou v MiB (1 048 576 bajtů).

Pokročilé ladění mikrofonu a STT je v hlavní sekci `speechRecognition` souboru `config.defaults.json`.

**Používat uloženou řeč pro krátké povely** (`referenceAudio`, standardně vypnuto) uchovává poslední přijatou větu alespoň o `referenceMinWords` slovech (výchozí hodnota 6, povolený rozsah 5–30) a nejvýše `referenceMaxSeconds` sekundách (12). Reference se ukládají místně do `.local/recognition-references/`, zvlášť podle názvu skutečně použitého mikrofonu a jazyka rozpoznávání. Přežijí obnovení stránky, zavření a otevření prohlížeče, zastavení naslouchání i restart Miky. Časově nevyprší; původní nastavení `referenceMaxAgeSeconds` se kvůli kompatibilitě přijímá, ale ignoruje. Nová vyhovující věta nahradí referenci pro daný mikrofon/jazyk, včetně věty od dalšího mluvčího; nejde o identifikaci mluvčího ani trénování modelu. Za nahrávky do `referenceTargetMaxSeconds` sekund (4) stránka připojí vzorek po pauze `referenceGapMs` milisekund (350). Do směrování vstupují pouze slova časově umístěná celá do nové nahrávky; slova překračující hranici způsobí odmítnutí. Jistota povelu se kontroluje bez převzetí vyšší jistoty z reference. Volbu kontextu povelů určuje původní délka povelu. Při spuštění se odpovídající uložený WAV načte a převzorkuje před začátkem naslouchání. Neplatné nahrávky a neúspěšné uložení zachovají původní soubor; chyba úložiště se zobrazí ve stavu reference a běžné rozpoznávání zůstává dostupné. Vypnutí funkce uložené reference ponechá. Přesná kontrola oslovení se nemění. Při zapnuté diagnostice obsahuje odeslaný diagnostický WAV i připojenou referenci a její hranice/zdrojové ID jsou v `options.reference` a `result.reference_audio`; přehrávání na stránce zachovává původní zvuk povelu. Trvalé reference jsou nezávislé na rotaci 30 diagnostických záznamů. Skript `scripts/benchmark_stt_reference.py` porovnává původní zvuk, referenci před ním a za ním při stejném nastavení dekodéru, uchovává vstupy v `test-output/` a zahrnuje kontroly s tichem. Výsledky uložených vzorků nejsou změřenou úspěšností pro jiné mluvčí či podmínky.

Pro místní diagnostiku zastav naslouchání a zapni **Nastavení → Přepis řeči na text (STT) → Diagnostika rozpoznávání → Ukládat místní diagnostiku rozpoznávání**. Volba se automaticky uloží jako `values.speechRecognition.diagnosticRecording` v `.local/config.json` a platí od dalšího přepisu. Každý požadavek STT pak uloží metadata, původní přepis, skóre jistoty a výsledek směrování v prohlížeči do `logs/recognition/<ID>.json` spolu s přesně odeslanou nahrávkou WAV v `test-output/recognition/<ID>.wav`. ID a časové značky v UTC odlišují opakované pokusy. Výsledek směrování `pending` znamená, že prohlížeč zatím nenahlásil rozhodnutí; `question` znamená předání textu do toku chatu, nikoli dokončení odpovědi. Nahrazené snímky řeči jsou označeny `stale`. Ukládání je ve výchozím stavu vypnuté; `diagnosticMaxRecords` omezuje počet uchovaných dvojic standardně na 30 (1–200). Vypnutím stejné volby ukládání nahrávek zastavíš. Existující soubory zůstávají místní až do rotace nebo odstranění.

Ve stejné sekci lze zapnout **Ukládat nahrávky hlasových dotazů** (`questionArchive`, ve výchozím nastavení vypnuto). Každý dotaz předaný z trvalého naslouchání do chatu uloží původní zvuk do `test-output/voice-questions/<ID>.wav` a záznam do `logs/voice-questions/<ID>.json`. Text může být předán i jako koncept při vypnutém automatickém odesílání. Záznam obsahuje původní přepis, text předaný do chatu a důvod přijetí: oslovení (`address`), fráze pro zahájení rozhovoru (`wake_phrase`) nebo už otevřený rozhovor (`open_conversation`). K WAV se nepřipojuje referenční řeč. **Nejvyšší počet uchovaných hlasových dotazů** (`questionArchiveMaxRecords`) má výchozí hodnotu 5 a rozsah 1–200. Při uložení dalšího dotazu se smažou dvojice nad nastavený limit. Archiv funguje i při vypnuté obecné diagnostice. Vypnutí archivu ponechá dosavadní soubory.

Volba **Používat textový slovník povelů při přepisu** je standardně zapnutá (`commandContext`). Pro automatické nahrávky do `commandContextMaxSeconds` sekund (výchozí hodnota 6, včetně ticha) přidává jako kontext oslovení a fráze zapnutých událostí v jazyce rozpoznávání. Kontext se načítá z existující konfigurace; prázdné seznamy zůstávají prázdné. Ruční diagnostika, automatická detekce jazyka a delší nahrávky používají původní přepis. Kontext může zlepšit krátké povely, ale také ovlivnit krátké běžné odpovědi; nenahrazuje kontrolu jistoty a nezaručuje správný přepis. Údaj `command_context_applied` ve výsledku ukazuje, zda byl použit. Přepínač i časový limit jsou v nastavení rozpoznávání řeči mezi volbami dekodéru.
Všechny tyto volby lze upravovat také v **Pokročilém rozpoznávání řeči**, v Nastavení konverzace.
Zpracování mikrofonu je v panelu mikrofonu. Panel rozpoznávání řeči obsahuje samostatné rozbalovací skupiny pro detekci/časování řeči, dekodér/filtr Silero, referenční nahrávky, diagnostiku rozpoznávání a čtyři profily kvality.
Změny se automaticky ukládají do `.local/config.json` pod `values.speechRecognition`; distribuční defaulty přepisují jen změněné položky.
Platí od dalšího záznamu/přepisu bez restartu serveru. Ovladače jsou během naslouchání nebo nahrávání zamčené;
před úpravou tuto činnost zastavte. Po změně zpracování již připojeného mikrofonu ručního nahrávání jej znovu připojte.
Úprava distribučních defaultů v souboru nadále vyžaduje restart serveru a obnovení stránky prohlížeče. Výchozí hodnoty zachovávají dosavadní odladěné chování.
Měňte vždy jednu hodnotu a v diagnostice porovnávejte stejnou nahrávku. Neplatná nebo neúplná konfigurace zabrání spuštění.

| Volba | Výchozí hodnota; povolený rozsah | Vliv a směr ladění |
| --- | --- | --- |
| `microphone.manual` / `microphone.listener` | `echoCancellation`, `noiseSuppression`, `autoGainControl`: booleany | Ruční nahrávání má vše vypnuté; naslouchání zapíná potlačení echa a šumu, automatické zesílení je vypnuté. Pokud mizí tiché slabiky, zkuste vypnout potlačení šumu; pro kolísavou hlasitost zapnout zesílení. Skutečné zpracování závisí na podpoře prohlížeče. Po změně znovu připojte mikrofon ručního nahrávání. |
| `preRollMs` | 500 ms; 0–3000, alespoň `startMs` | Zvuk uchovaný před potvrzením řeči. Zvyšte, pokud mizí začátky slov. |
| `startMs` | 160 ms; 10–1000 | Souvislý zvuk nutný pro zahájení řeči. Zvyšte proti nárazům; snižte pro krátké, tiché povely. |
| `continuationMs` | 120 ms; 10–1000 | Souvislý zvuk nutný pro obnovení koncové pauzy. Zvyšte proti kliknutí; snižte, pokud systém přehlíží krátká pokračování. |
| `minVoicedMs` | 250 ms; 0–3000 | Minimum hlasu nad prahem před automatickým STT. Zvyšte proti ruchům; snižte, pokud krátké odpovědi vůbec nedojdou do STT. |
| `outputCooldownMs` | 650 ms; 0–5000 | Čekání po přehrávání před obnovením mikrofonu, pokud je naslouchání během odpovědi vypnuté. Zvyšte, pokud mikrofon zachytává konec hlasu asistenta. |
| `automaticVad` | `true` | Filtr Silero v automatickém hlasovém režimu. Ruční diagnostika používá dosavadní checkbox VAD. Vypnutí může propustit ruchy a vymyšlené přepisy. |
| `vadThreshold` | 0.5; 0–1 | Práh řeči Silero. Nižší hodnota propustí tišší řeč i více šumu; vyšší odmítne více zvuku. |
| `vadMinSpeechMs` | 0 ms; 0–3000 | Zahodí úseky řeči Silero kratší než tato doba. Zvyšujte opatrně: mohou mizet krátké povely. |
| `vadSilenceMs` | 700 ms; 0–5000 | Ticho oddělující úseky Silero uvnitř odeslaného audia; jde o jinou hodnotu než koncovou pauzu promluvy v prohlížeči. |
| `vadSpeechPadMs` | 300 ms na každé straně; 0–3000 | Rezerva kolem úseků řeči Silero. Zvyšte, pokud filtr ořezává okraje slov. |
| `beamSize` | 5; celé číslo 1–20 | Šířka hledání dekodéru. Nižší hodnota může zkrátit výpočet; vyšší zvětší hledání a může změnit přesnost. |
| `temperature` | 0; 0–1 | Vzorkování dekodéru. Nula upřednostňuje opakovatelné výsledky; nenulové hodnoty přidávají variabilitu. |
| `conditionOnPreviousText` | `false` | Využití textu předchozích oken dekodéru v jedné nahrávce, nikdy předchozích konverzací. Zapnutí může pomoci návaznosti, ale také šířit opakování. |
| `qualityLevels` | Čtyři pojmenované profily odpovídající výběru přísnosti | Každý profil má `wordNoSpeech` a `wordLogprob` pro jednoslovné přepisy, `noSpeech` a `logprob` pro delší přepisy a `compressionRatio` pro opakování. Zvýšení maxim absence řeči (0–1), snížení minim logaritmické pravděpodobnosti (−10–0) nebo zvýšení maxima komprese (1–10) propustí více přepisů. Opačná změna více odmítá. Skóre jsou heuristiky, nikoli kalibrované pravděpodobnosti. |

Volby dekodéru a Silero platí pro ruční i automatický přepis; odmítání podle kvality platí jen pro automatické odesílání.
Ruční diagnostika uchovává původní přepis, skóre jistoty segmentů i upozornění na kvalitu.
Dosavadní `settings.listenThreshold` (dBFS), `settings.listenSilence` (ms), model, jazyk a `sttStrictness` zůstávají dostupné v rozhraní;
jejich uložené hodnoty mají přednost před distribučními defaulty. Ochranné limity délky záznamu, formátu WAV a velikosti požadavku zůstávají pevné.

Sdílejí rozpoznávací model a výpočet, VAD, automatické kroky, startovací a ukončovací frázi,
pravidla naslouchání, citlivost a pauzu, hlas a rychlost čtení, čtení po větách, LLM model, statickou lokalitu a volby avatara.
Seznam hlasů, modelů a mikrofonů se doplní asynchronně a uložený výběr se obnoví, pokud je dostupný.
Nedostupný model/hlas/mikrofon se nenutí; použije se dostupná výchozí volba.
Výběr mikrofonu i webkamery se ukládá do `.local/config.json` (`values.microphone`, `values.cameraDevice`),
společně s názvy zařízení (`microphoneLabel`, `cameraDeviceLabel`). V jiném prohlížeči nebo desktopové aplikaci
se při odlišném ID použije jednoznačná shoda názvu; názvy mohou vyžadovat povolení přístupu k zařízení.
Pokud zařízení chybí nebo je shoda nejednoznačná, použije se výchozí zařízení a uložená volba zůstane zachovaná.
Starý výběr mikrofonu z prohlížeče se automaticky převede, pokud config ještě nemá vlastní volbu.
Checkbox polohy prohlížeče a volby hudebního vstupu zůstávají v `localStorage` pod klíčem `hlas.device.v1`.
Pokud prohlížeč ukládání zakáže, serverové nastavení zůstává funkční.

Serverové nastavení je společné pro všechny klienty stejné instalace. Volby zařízení platí pouze pro daný prohlížeč a adresu.
Další otevřená stránka načte změny při otevření nebo obnovení; běžící rozhovor se změnami v jiné kartě nepřenastavuje.
Pro hlasový režim používej jednu kartu. Neukládá se zapnutí mikrofonu, zvukové nahrávky ani rozepsaná neodeslaná otázka.
Textové rozhovory, souhrny a výslovně uložené vzpomínky se ukládají do SQLite; automatické odvozování paměti zůstává v [FUTURE_WORK.cs.md](FUTURE_WORK.cs.md).

### Bluetooth headsety: kvalita hudby při aktivním mikrofonu

Klasické Bluetooth headsety používají A2DP pro kvalitní stereofonní hudbu a HFP/HSP pro současný vstup mikrofonu a přehrávání. Otevření mikrofonu sluchátek může přepnout přehrávání do méně kvalitního, obvykle monofonního hovorového režimu, což ovlivní hudbu i hlas Miky. Průběžné naslouchání drží mikrofon otevřený i při čekání na oslovení. Jde o omezení Bluetooth profilů, nikoli nastavení rozpoznávání řeči nebo analýzy hudby v Mice. Příklady sluchátek bez podpory LE Audio jsou Sony WH-CH700N a WH-CH720N.

- **Dočasné řešení:** při poslechu hudby nebo sledování tančící Miky vypni naslouchání horním tlačítkem a podle potřeby ho zase zapni. Tím se uvolní mikrofon naslouchání; systém obvykle automaticky obnoví hudební režim, případně s krátkou prodlevou. Při vypnutém naslouchání nejsou dostupné hlasové povely. Mikrofon sluchátek musí uvolnit také případné testovací nahrávání, analýza hudby přes mikrofon, jiná karta prohlížeče nebo aplikace. Pouhé ztlumení vstupu ani ukončení hlasového rozhovoru jej nemusí uvolnit. Pro analýzu hudby použij sdílený zvuk nebo Windows WASAPI, aby tanec pokračoval bez mikrofonu sluchátek.
- **Zachování hlasových povelů:** sluchátka ponech jako výstup Windows pro hudbu i hlas Miky, ale v **Nastavení → Mikrofon** výslovně vyber mikrofon webkamery, notebooku nebo USB mikrofon. Po změně vstupu zastav a znovu spusť naslouchání; uvolni také případný připojený testovací mikrofon. Pro použití mikrofonu webkamery nemusí být zapnutý její obraz. Mikrofon sluchátek nesmí držet otevřený jiná aplikace.
- **Sluchátka s LE Audio:** Bluetooth přenos a kodeky řeší Windows, ovladače a sluchátka; Mika nepotřebuje zvláštní úpravy kódu, pouze výběr požadovaného mikrofonu. Stereo při aktivním mikrofonu vyžaduje kompatibilní hardware s LE Audio na obou stranách, odpovídající ovladače a aktualizované Windows 11 24H2 nebo novější. Samotné Bluetooth 5.x podporu nezaručuje a ani LE Audio nezaručuje úplně stejnou kvalitu jako při vypnutém mikrofonu. Viz [ověření podpory LE Audio](https://support.microsoft.com/en-gb/windows/hardware/bluetooth/check-if-a-windows-11-device-supports-bluetooth-low-energy-audio) a [nastavení kvality a požadavky](https://support.microsoft.com/en-gb/windows/hardware/bluetooth/configuring-bluetooth-le-audio-quality-settings-on-windows-11) od Microsoftu.

## Vzhled aplikace

Na stránce rozhovoru otevři **Nastavení → Nastavení aplikace → Vzhled**.
Vyber **Tmavý / Světlý** motiv a barevnou variantu **Zelená, Modrá, Fialová, Růžová, Jantarová nebo Jarvis**.
Varianta **Jarvis** používá tyrkysové odstíny podle stejnojmenného režimu zobrazení; v tmavém motivu má téměř černý základ a akcent ve stejné barvě jako vnější vlny. Funguje i ve světlém motivu a lze ji vybrat nezávisle na pozadí avatara.
Změna se projeví hned v celé aplikaci včetně formulářů, chatu, Markdownu, stavů, notifikací a pozadí avatara.
Hologram Jarvise včetně záře přebírá odstín z vybrané barevné varianty. Varianta **Jarvis** zachovává jeho původní tyrkysovou.
Nemění osvětlení ani materiály samotného VRM modelu.

Volby `themeMode` a `themeColor` jsou uložené ve společném serverovém `config.json` a zálohách.
Další otevřená stránka je převezme při načtení stejně jako ostatní nastavení.
Pro první vykreslení se používá malá kopie posledního motivu v `localStorage` (`hlas.theme.v1`),
kterou po načtení přepíše nastavení ze serveru. Nejde o jediné úložiště vzhledu.
Výchozí motiv je tmavý se zelenou variantou. Témata nepotřebují žádnou CDN nebo další službu.

Ověření: `node tests/test_theme.cjs` kontroluje všech deset kombinací a kontrast hlavních textů,
tlačítek a chyb alespoň 4,5:1; `tests/test_settings_view.cjs` kontroluje okamžitou změnu a uložení mezi stránkami.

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

## Připomínky

Zvoneček v liště konverzace otevírá **Upozornění**, samostatnou historii spuštěných připomínek. Číslo u ikony udává počet nepřečtených položek. Kliknutím na položku ji označíš jako přečtenou; otevření seznamu, hlasové přehrání ani doručení přes Windows stav přečtení nemění. Seznam nejprve zobrazí posledních 20 položek; **Načíst další** zpřístupní starší. Připomínky, historie a stav přečtení se ukládají do společné `.local/conversations.sqlite3` v tabulkách `reminders` a `notifications` a zůstávají zachované po restartu i smazání naplánované připomínky. Opakované pokusy o doručení používají stejnou položku. Historie začíná připomínkami spuštěnými po instalaci této funkce; dříve dokončené připomínky se nedoplňují. Připomínky i historie upozornění včetně stavu přečtení jsou součástí záloh a obnovy databáze. `notifications.reminder_id` odkazuje cizím klíčem na `reminders.id`; smazaná připomínka zůstane v databázi označená jako smazaná, aby se zachoval zdroj upozornění. Při prvním spuštění se automaticky převedou původní `reminders.json` a `notifications.sqlite3`, včetně ID a stavu přečtení. Původní soubory zůstanou nedotčené a po úspěšném převodu se již nepoužívají. U starších upozornění, jejichž připomínka už byla smazána, se uchová původní ID a text; neznámé časy připomínky zůstanou prázdné. Starší zálohy tato data neobsahují.

V **Nastavení → Připomínky** zadej text a budoucí datum a čas a klikni na **Přidat připomínku**. Připomínky se ukládají místně; server kontroluje jejich čas, dokud běží. K hlasovému přehrání musí být otevřená stránka aplikace.

Připomínky po dosažení času zůstávají čekající, dokud frontend nepotvrdí dokončení přehrání jejich textu. Neúspěšné nebo přerušené přehrání se opakuje. Zavření frontendu ani restart serveru čekající připomínky nezahodí. Pokud přehrání skončí, ale potvrzení se ztratí, připomínka může zaznít znovu. Dříve dokončené připomínky se automaticky neobnovují.

## Obrázky a dokumenty

U otázky lze vybrat **Přiložit obrázek nebo dokument** v obou obrazovkách. Podporovány jsou:

- PNG, JPEG a WebP jako obrazové vstupy s vysokým detailem.
- PDF jako souborový vstup pro model včetně stránek s obrazovým obsahem.
- DOCX jako lokálně získaný text (bez vložených obrázků); pro vizuální obsah použij PDF.
- TXT, Markdown, CSV a JSON v UTF-8 jako text.

Výchozí limit je 4 soubory k otázce, 5 MiB na soubor a 10 MiB dohromady; limity lze měnit v Nastavení. Textové přílohy mají navíc limit 60 000 znaků
na soubor a 100 000 znaků dohromady. Před odesláním lze přílohy odebrat. Otázka může být i prázdná;
pak se doplní žádost o popis/shrnutí souborů. Automatické odeslání hlasové otázky zahrne právě vybrané přílohy.

Přílohy se ukládají do `.local/files/RRRR/MM/` pod názvem s časem UTC a náhodným ID;
SQLite obsahuje jejich původní názvy, relativní cesty, velikosti, kontrolní součty a vazby na zprávy.
Uloží se spolu s otázkou, i když odpověď později selže.
V historii je lze stáhnout kliknutím na název. Po znovuotevření rozhovoru je model dostane znovu,
pokud je původní výměna stále v používaném kontextu. Pro přílohy v jednom kontextu výchozí limit činí 20 MiB a 100 000 znaků textu; oba rozpočty lze nastavit.
Přílohy jsou součástí zálohování. Smazání zpráv nebo rozhovoru je pouze měkké a přílohy zachová; jejich živé soubory odstraní až samostatně potvrzené trvalé vyčištění. Starší zálohy zůstávají.
Export JSON/Markdown uvádí metadata a názvy příloh, ne jejich binární obsah; pro úplnou obnovu použij zálohu včetně složky `objects`.

Vybrané soubory se při odeslání zpracují podle schopností vybraného poskytovatele a modelu.
Přímé přílohy PDF podporuje ChatGPT. Chyba poskytovatele se zobrazí v rozhovoru. Není používán další placený převodní ani OCR servis.
Databáze používá aktuální schéma verze 3. Starší databázová schémata se automaticky nepřevádějí.

Ověření: `python -m unittest tests.test_time_attachments tests.test_backend`; `node tests/test_attachments.cjs`.
Formáty API: [obrazové vstupy](https://developers.openai.com/api/docs/guides/images-vision),
[souborové vstupy](https://developers.openai.com/api/docs/guides/file-inputs).

### Soubory vytvořené z odpovědi

Požádej například: **Vytvoř mi ke stažení CSV se sloupci město a počet a dvěma ukázkovými řádky.**
ChatGPT připraví obsah a aplikace jej místně uloží jako TXT, MD, CSV nebo JSON. Pod odpovědí se objeví
odkaz ke stažení; zůstane dostupný v historii i po restartu a soubor se zahrne do záloh.
Obsah souborového bloku se v bublině nahradí názvem a hlas jej nečte. Zdrojový text zůstává v uložené zprávě.
Limit jsou čtyři výstupní soubory po 1 MiB; kontroluje se název, přípona a u JSON také platnost obsahu.
Kód ani příkazy z odpovědi se nespouštějí.

Používané připojení **Sign in with ChatGPT** zatím nepodporuje nástroje Image Generation ani Code Interpreter.
Proto tato funkce negeneruje obrázky, PDF nebo DOCX ani nestahuje soubory z virtuálního prostředí ChatGPT.
Nevyžaduje další placené API. Viz [omezení připojení](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations).

## Základní profil

**Jak se jmenuješ?** určuje jméno uživatele nad zprávami v chatu. Je oddělené od
**Jak tě mám oslovovat?**, které řídí oslovení v odpovědích (například jméno „Anna“
a oslovení „Anno“). Jméno asistenta v hlavičce bere pole **Jak se mám oslovovat?**.
Hlavičky používají aktuální nastavená jména i v uložených rozhovorech. U zpráv s platným
časovým údajem je místní čas prohlížeče; u zpráv z jiného místního dne také datum.
Uložené časy zůstávají po obnovení stránky. Starším zprávám bez platného údaje se čas nevymýšlí.

Nastavení používá širší dialog se svislými textovými záložkami vlevo a vybranou sekcí vpravo, bez ikon v navigaci a bez vyhledávání. Seznam sekcí a obsah se posouvají nezávisle. Záložky lze přepínat šipkami nahoru/dolů nebo klávesami Home/End; při opětovném otevření dialogu zůstane vybraná stejná sekce. Vnořené rozbalovací skupiny zachovávají dosavadní chování.

V Nastavení rozhovoru je záložka **Můj profil**.
Nabízí oslovení, tykání/vykání,
délku odpovědí, informace o uživateli a další pokyny. Jazyk odpovědí určuje nastavení „Jazyk komunikace“.
Oslovení lze zadat rovnou ve tvaru, který má asistent používat, například „Anno“.
Volba **Pohlaví / rod při oslovování** určuje tvary jako „máš rád“ / „máš ráda“ (pouze muž nebo žena).
Je nezávislá na rodu postavy asistenta a ukládá se stejně jako ostatní údaje profilu.

Volitelná **Přibližná věková skupina** nabízí Neuvedeno (výchozí), Méně než 8 let, 8–12, 13–15, 16–17 a 18 a více let.
Při zapnutém profilu se vybraná skupina předává modelu jako vodítko pro slovník, příklady a složitost vysvětlení;
neurčuje skutečné znalosti a model má respektovat uvedené zkušenosti bez povýšeného vyjadřování.
Nejde o přístupové omezení, ověření věku ani záruku vhodnosti odpovědí; podmínky služby a bezpečnostní pravidla zůstávají platné.
Neuvedeno žádnou skupinu nepředává a věk se neodhaduje z profilu ani historie. Neuchovává se datum narození.
Volba se ukládá automaticky jako `values.profileAgeGroup`; stávající profily zůstávají bez uvedené skupiny.
Samotná nabídka dětských skupin neřeší požadavky poskytovatele na používání služby dětmi, zejména mladšími 13 let.

Profil se ukládá automaticky do `.local/config.json` jako pole `profile*` ve `values`, zálohuje se
a sdílí mezi klienty stejného serveru. Před odesláním otázky se dokončí rozpracované ukládání;
při neúspěchu otázka zůstane v poli. Server přidává aktuální profil při každém požadavku,
takže platí také v nových chatech a po restartu. Konkrétní pokyn v otázce má přednost před obecnou preferencí.
Změna profilu se projeví od další otázky, ne zpětně v již vytvořených odpovědích.

Checkbox **Používat profil v rozhovoru** umožňuje předávání vypnout bez ztráty vyplněných polí.
Vymazání pole se uloží jako odstranění daného údaje z aktuálního profilu. Starší textové odpovědi a zálohy
se tím nemažou a informace již zmíněná v daném chatu může být stále v jeho historii.
Profil se nepřebírá automaticky z běžného ChatGPT a nevyplňuje se automatickými odhady. Je oddělený od výslovně uložených vzpomínek popsaných níže.
Při zapnutí dostává vybraný model vyplněné údaje spolu s každou otázkou.

Rozbalovací sekce **Převzít vybrané preference z ChatGPT** připraví zadání podle jména, role a povahy
zapnuté postavy asistenta; při vypnuté postavě je zadání obecné. Jazyk zadání určuje **Jazyk komunikace**.
Zadání vybírá informace podle účelu a role příjemce, slučuje podobné body a žádá nejvýše 3–5 krátkých bodů v každé sekci, cílově do 500 znaků pro zájmy a 600 pro komunikaci. Technický styl ChatGPT nepřenáší automaticky na přátelskou postavu; soukromé údaje zůstávají vyloučené bez ohledu na roli.
Uživatelský profil ani rozhovory se do zadání nevkládají. Vpravo v řádku názvu zadání je odkaz **Otevřít ChatGPT** a za ním ikona s tooltipem **Kopírovat zadání**, která zkopíruje aktuální text;
při nedostupné schránce jej označí k ručnímu kopírování. **Otevřít ChatGPT** otevře běžný web bez předání textu.
Zadání odešlete sami v novém běžném chatu ChatGPT; dotaz i odpověď budou v jeho historii.
Odpověď nejprve zkontrolujte tam a do Miky přeneste jen údaje, které s ní chcete sdílet.
Sekci **Zájmy a zvyklosti** vložte do stávajícího pole **Co o tobě má asistent vědět?** a sekci
**Preference komunikace** do **Další pokyny pro odpovědi**; zachovejte dosavadní údaje podle potřeby.
Nevznikají další profilová pole ani tlačítko pro uložení: změny se ukládají automaticky jako dosud.
Obě textová pole při vložení ze schránky a po dokončení úpravy odstraňují prázdné řádky včetně řádků obsahujících jen mezery; odřádkování jednotlivých položek zůstává zachované.
Funkce nestahuje historii ani paměť ChatGPT a nic automaticky neodesílá.
Tento ruční, jednosměrný přenos vybraných údajů je dokončený rozsah funkce; další získávání dat z ChatGPT
ani opačná synchronizace nejsou plánované. Historie obou prostředí zůstávají oddělené.
Důvěrné či osobní informace určené pouze pro ChatGPT se nemají přenášet ani prostřednictvím souhrnů
nebo odvozených preferencí; ani samotné označení údaje jako preference neznamená souhlas se sdílením.
Výběr probíhá před vložením do Miky, nikoli stažením širšího obsahu a jeho následným filtrováním v aplikaci.
Nejde o synchronizaci s běžným ChatGPT; předávání zapnutého profilu modelu při odpovídání v Mice funguje jako dosud.

Testy: `python -m unittest tests.test_profile tests.test_backend tests.test_chatgpt`; `node tests/test_settings_view.cjs`.

## Formátování odpovědí

V **Můj profil → Zobrazení odpovědí** lze zvolit:

- **Prostý text**: zobrazí původní značky bez interpretace.
- **Markdown · CommonMark**: tučné písmo, kurzíva, nadpisy, seznamy, citace, odkazy a bloky kódu.
- **Rozšířený Markdown** (výchozí): navíc tabulky a přeškrtnutí. Není to kompletní implementace všech rozšíření GitHubu.

Volba se ukládá na server jako `responseFormat`, platí pro obě obrazovky a překreslí i uložené odpovědi.
Určuje pouze zobrazení; nemění instrukce LLM, historii ani text předaný hlasu. Uživatelovy zprávy zůstávají prostým textem.
Různé modely mohou vracet různá rozšíření nebo jen obyčejný text; aplikace formát automaticky neurčuje.
LaTeX a jiné značkovací jazyky zatím nemají zvláštní renderer.

Používá se místně přibalený [markdown-it](https://github.com/markdown-it/markdown-it), bez CDN.
HTML ve zprávách se nespouští, obrázky vložené Markdownem se nestahují a klikatelné jsou pouze odkazy HTTP/HTTPS bez přihlašovacích údajů.
Přílohy mají nadále své samostatné odkazy. Kód a tabulky lze vodorovně posouvat.
Při úpravě rendereru vytvoř balíček pomocí `npm.cmd run build:markdown`; licence jsou v `web/vendor/markdown.LICENSE.txt`.

## Profil asistenta

V Nastavení rozhovoru je záložka **Profil asistenta**.
Samostatně určuje jméno asistenta, konverzační roli, povahu a rod, ve kterém o sobě mluví.
Například jméno **Mika**, role **přátelská virtuální společnice**, ženský rod a klidný přímý styl.
Ženský rod vede k tvarům „ráda“, „připravená“; mužský k „rád“, „připravený“.
Automatická ani neutrální volba se nenabízí; rod se volí výslovně.

Nastavení se automaticky ukládá v `config.json` v polích `assistant*` a při zapnutí se předává s každou otázkou.
Je nezávislé na uživatelském profilu a platí i v novém chatu. Checkbox jej vypne bez smazání údajů.
Jméno asistenta nemění oslovení uživatele, český hlas, model avatara ani startovací frázi; ty nastav zvlášť.
Role neurčuje nové skutečné schopnosti ani nástroje. Změny se použijí od další otázky a nemažou starší zprávy.
Testy: `python -m unittest tests.test_assistant tests.test_backend tests.test_chatgpt`; `node tests/test_settings_view.cjs`.

## Úložiště, zálohy a správa rozhovorů

Data jsou vždy ve složce `.local` v kořeni projektu, nezávisle na pracovním adresáři při spuštění:

```text
.local/
  config.json               společné nastavení a verze
  conversations.sqlite3     rozhovory, zprávy, stavy, modely, citované zdroje, připomínky a upozornění
  connections.dpapi         přihlášení šifrované pro aktuálního uživatele Windows
  files/RRRR/MM/            vstupní přílohy a vytvořené soubory
  backups/RRRR-MM-DD.zip    posledních 7 denních snímků databáze, konfigurace a manifestu
  backups/objects/          sdílené kopie souborů podle SHA-256
  exports/                  ruční exporty JSON a Markdown
```

Společné nastavení se načítá ze serveru před spuštěním ovladačů aplikace. Původní úložiště `hlas.settings.v1` se nepoužívá; prohlížeč uchovává pouze vlastní volby zařízení.
Konfigurace se zapisuje atomicky; při poškozeném JSONu se soubor automaticky nepřepíše.
Po ruční úpravě konfigurace restartuj server. Tokeny nepatří do konfigurace ani exportů.

V bloku rozhovoru je **Uložené rozhovory**: vyber, otevři, přejmenuj nebo smaž chat a stáhni JSON/Markdown.
**Nový rozhovor** založí další chat a předchozí ponechá v seznamu. Po restartu se obnoví naposledy vybraný chat,
bez automatického čtení starých odpovědí. Všechny klienty jedné instalace spojuje jeden aktuálně vybraný chat;
změnu aktivního chatu během odesílání z jiné karty server odmítne.

Otázka se uloží před zahájením požadavku. Rozpracovaný text se průběžně zapisuje přibližně po 0,8 s;
poslední zlomek sekundy při tvrdém pádu nemusí být zachován. Po novém startu mají rozpracované zprávy
stav `interrupted` a zobrazí se jako **NEDOKONČENO**. Přerušené a chybové výměny jsou v archivu,
ale nepřidávají se do kontextu pro model. Ukládání běží lokálně i při výpadku připojení k OpenAI.

Archiv nemá původní limit 25 výměn. Model ve výchozím nastavení dostane posledních nejvýše 24 dokončených výměn do 100 000 znaků
a aktuální otázku. Limity počtu zpráv a znaků lze měnit v **Nastavení → Konverzace, ukládání a výkon**;
kontext zachovává celé dvojice otázka/odpověď a jeho zkrácení nemaže archiv.
Starší části zůstávají uložené; při zapnuté volbě se automaticky shrnují. K dispozici jsou také výslovně uložené vzpomínky; viz níže.
Zbývající rozšíření jsou v [FUTURE_WORK.cs.md](FUTURE_WORK.cs.md).

Po spuštění, změně nastavení a dokončení/přerušení odpovědi se aktualizuje dnešní záloha přes SQLite backup API.
Ve výchozím nastavení se uchovává posledních 7 dat, ve kterých záloha vznikla; počet lze nastavit. Tlačítko **Zálohovat nyní** ji aktualizuje ručně.
Denní ZIP obsahuje databázi, konfiguraci a seznam souborů s kontrolními součty. Samotné přílohy jsou v `backups/objects/`;
stejný obsah se uloží jen jednou a odstraní se až tehdy, když jej nepotřebuje žádná uchovávaná záloha.
**Samotný ZIP nestačí: při přenosu záloh zachovej i celou složku `objects`.**
Smazání chatu nesmaže existující exporty ani zálohy. Zálohy nejsou šifrované; obsahují rozhovory i přílohy.
Přihlášení se do záloh nekopíruje a jeho DPAPI soubor není přenositelný na libovolného uživatele/počítač.
Pro přesun celé instalace zastav server před kopírováním `.local`; u běžící SQLite databáze nekopíruj jen hlavní soubor,
protože může používat soubory `-wal` a `-shm`. Nestačí přenést jen databázi: soubory jsou samostatně.

Obnovu lze nejdříve bezpečně připravit do nového prázdného adresáře (datum nahraď názvem své zálohy):

```powershell
.\.venv\Scripts\python.exe scripts/restore_backup.py .local/backups 2026-11-05.zip .local-restored
```

Obnova ověří kontrolní součty, integritu databáze a shodu se seznamem souborů. Existující neprázdný cíl odmítne přepsat.
Pro použití obnovených dat zastav server, odlož původní `.local` a přesuň obnovený adresář na její místo.
Přihlášení není součástí zálohy; přihlas se znovu nebo zachovej svůj původní `connections.dpapi` pro stejného uživatele Windows.
Při neúspěšné obnově zvol pro další pokus nový prázdný cíl. Původní data se při obnově nemění.

Testy: `python -m unittest tests.test_storage tests.test_backend`; `node tests/test_settings_view.cjs`, `node tests/test_library.cjs`, `node tests/test_boot.cjs`.

### Souhrny a vzpomínky

Panel nastavení je rozdělený do tří trvale otevřených boxů: **Souhrn vybraného uloženého rozhovoru** (volba souhrnů, obsah, zdroje a přegenerování), **Témata a historie zpráv** (automatické zařazování, otevření historie a vnořená sbalovací **Organizace témat** s limity) a **Uložené vzpomínky** (používání paměti, hledání, stránkování a editor). Společné obnovení souhrnů a vzpomínek je nad boxy; původní zprávy souhrnu zůstávají samostatně rozbalitelné.

Při zapnuté organizaci témat se automatické dotazy na souhrny jednotlivých rozhovorů nahrazují tříděním a souhrny témat na pozadí. Následující popis automatických souhrnů rozhovorů platí při vypnuté organizaci témat. Ruční přegenerování starého souhrnu zůstává dostupné a používá další AI požadavek.

V **Nastavení → Souhrny a vzpomínky** jsou dvě nezávislé volby, výchozí zapnuté:
**Používat automatické souhrny rozhovorů** a **Používat uložené vzpomínky napříč rozhovory**.
Vypnutí používání nesmaže uložená data. Souhrn patří jednomu rozhovoru; vzpomínky jsou společné pro tuto instalaci.

Po uložení běžné odpovědi se na pozadí aktualizuje souhrn starších dokončených zpráv mimo okno kontextu,
až přibudou alespoň čtyři dosud nezahrnuté výměny. Hlas může mezitím pokračovat v přehrávání.
Nová otázka má přednost, rozpracovaná aktualizace se zruší a model dostane poslední uložený souhrn, pokud se
nepřekrývá s aktuálním oknem. Po další dokončené odpovědi se souhrn může zkusit doplnit znovu.
Automaticky se zpracuje nejvýše 16 výměn na jednu aktualizaci. Větší archiv se doplňuje postupně.
Požadavky mají omezenou velikost a dlouhé texty se rozdělí bez zahození konce.
Zadání žádá stručné body bez opakování a běžných pozdravů, cílově 1 000–1 500 znaků u delšího rozhovoru a méně u krátkého; jde o pokyn modelu, nikoli zaručenou délku. Souhrn má nejvýše 6 000 znaků, navazuje na předchozí verzi a uchovává čísla zdrojových zpráv. Přílohy ani jejich obsah se při shrnování znovu nenačítají.
Model dostává souhrn společně s posledními výměnami. Při nulovém limitu aktuálního kontextu se souhrny nepředávají ani automaticky nevytvářejí.
Zvětšení okna kontextu nesmí přidat souhrn překrývající stejné zprávy.

V přehledu je souhrn rozhovoru vybraného v **Uložených rozhovorech**, datum, použitý model a rozbalitelné původní zprávy.
**Znovu vytvořit souhrn vybraným modelem** znovu zpracuje celou starší část; i menší než čtyři výměny.
Původní zprávy zůstávají zachované. Souhrn může být nepřesný; ověřuj ho podle zdrojů.
Tvorba používá další požadavky a limity připojeného účtu. Při chybě se zachová předchozí verze a u příslušné odpovědi
se zobrazí upozornění.

Řekni nebo napiš například **Miko, zapamatuj si, mám rád astronomii**. Uloží se přesně `mám rád astronomii`,
bez odhadování modelem a bez volání LLM; potvrzení vznikne až společně s úspěšným zápisem vzpomínky.
Povel funguje také bez oslovení, anglicky například **Mika, remember that I like astronomy**.
Používá aktuální oslovení a jazykové profily, ignoruje velikost písmen a diakritiku a musí být na začátku otázky.
Neřeší odkazy typu „zapamatuj si tohle“: uveď celý údaj. Otázky s přílohami se zpracují běžným modelem.
Hlasový povel dál podléhá pravidlům oslovení a odesílání přepisu. Přehled **Povely** zobrazuje také ukládání vzpomínek podle aktuálního jazyka a nastavených prefixů. Úpravy vzpomínek se provádějí v přehledu; mazání je dostupné také povelem pro zapomenutí, viz níže.

Přehled umožňuje ruční přidání, úpravu a smazání vzpomínek po 1 000 znacích, s hledáním a stránkováním po 100 položkách; shodný nový text nevytvoří duplicitu.
Zachovává datum vzniku a úpravy i odkaz na zdrojový rozhovor a číslo zprávy, pokud vznikla povelem.
Měkké smazání zdrojového chatu vzpomínku ponechá a označí její zdroj jako smazaný; vazby se fyzicky odstraní až při trvalém vyčištění. Rozepsané úpravy se při chybě zápisu zachovají.
Pro otázku místní fulltextový index dohledá nejvýše 20 kandidátů a tři nejnovější vzpomínky. Z nich se vybírá podle společných slov bez diakritiky,
nejvýše 12 položek a 8 000 znaků; jde o jednoduchý výběr bez embeddingů a rozpoznávání synonym.
Při zapnutém používání dostává vybrané údaje model rozhovoru. Vypnutí vzpomínek nefiltruje stejné údaje z původních zpráv ani souhrnu aktuálního rozhovoru. Model je dostává jako referenční data;
aktuální otázka a profil mají přednost. Při zapnutých modelových povelech jsou navíc dostupné ověřované nástroje pro výslovné uložení a zapomenutí, viz níže.

Vzpomínky a souhrny se ukládají v SQLite a zahrnují do běžných záloh a obnovy.
Smazání vzpomínky neodstraní údaj z původních zpráv, souhrnů, exportů ani starších záloh.
Změna se projeví při dalším požadavku; již odeslaný kontext nelze vzít zpět.
Automatické odvozování osobních údajů ani přebírání historie běžného ChatGPT se neprovádí.
Volby a definice systémové události **Uložit vzpomínku** patří do `.local/config.json` s výchozími hodnotami v `config.defaults.json`. V **Reakcích na události** lze změnit české/anglické prefixy, odpovědi, animace, výběr, časování a odstup opakování. Výchozí reakce je krátké potvrzení a přikývnutí. Odpověď a animace se spustí až po úspěšném zápisu; běžné předčítání potvrzení se přitom vynechá, aby se hlas nezdvojil. Prázdné odpovědi ponechají potvrzení v chatu bez hlasové repliky; prázdné animace vypnou pohyb. Vypnutí události nebo vymazání jejích frází vypne odpovídající povel. Náhled přehraje reakci bez ukládání a dvojklik pro tuto událost není dostupný, protože chybí text k uložení.
Povely pro uložení a zapomenutí vzpomínky se nastavují výhradně ve frázích příslušných událostí v `eventReactions`. Prázdné fráze vypnou povel; vlastní texty a jazykové varianty zůstávají zachované.
Zadání pro souhrny a lokalizovaná potvrzení jsou samostatně v `data/conversation_memory.json`.

Ověření: `python -m unittest tests.test_conversation_memory tests.test_backend`, `node tests/test_conversation_memory.cjs`.

### Témata a hromadná správa zpráv

**Témata a historie zpráv** nad živým chatem a v nastavení otevírají historii po 50 zprávách, fulltextové hledání a témata. Živý chat načítá omezené poslední okno (nejméně 200 zpráv); starší obsah zůstává v historii. Samostatné vazby umožňují jednu zprávu v několika tématech nebo bez tématu.

Checkboxy vybírají nejvýše 500 zpráv i napříč stránkami, Shift-klik blok na aktuální stránce. Zaškrtnutá témata jsou cílem hromadných akcí. Lze vytvořit téma z výběru, přejmenovat, uzavřít, znovu otevřít a sloučit témata. **Navázat na toto téma** upřednostní jeho kontext bez vynucení zařazení odboček; návaznost lze zrušit. Ruční přiřazení jsou označená a chráněná; odvolání vrací vazbu do automatické správy. Odebrání vytváří zákaz automatického návratu do tématu. **Znovu povolit automatické zařazení** tento zákaz ruší u zaškrtnutých témat a také ruší celkové vyloučení zpráv. Poslední hromadnou úpravu lze vrátit, pokud organizace mezitím nezměnila data.

**Automaticky zařazovat zprávy do témat** je výchozí zapnuté, při zavedení pouze pro nové zprávy. Jeden občasný dotaz na stejný vybraný model jako rozhovor třídí zprávy a shrnuje témata bez akčních nástrojů. Výchozí hodnoty: dávka 12 zpráv, zveřejnění tématu po 4 souvisejících zprávách, nejvýše 8 pokusů za den UTC a odstup alespoň 600 sekund. Počítají se jednotlivé zprávy uživatele i asistenta. Nastavení je v **Organizaci témat**; nula denních dotazů zastaví organizační volání. Při použití ChatGPT se i pomocné dotazy započítávají do využití služby. Samostatná evidence počtů neposkytuje přesný údaj o kreditech.

Vypnutí automatiky ponechá data a ruční správu. Přepočet nezařazených i celé historie včetně starých zpráv vyžaduje potvrzení, zachovává ruční zásahy a běží po dávkách s průběhem a zastavením; pokračuje po restartu. Je dostupný i s vypnutou automatikou. Limity a odstup zahrnují také ruční přepočty a neúspěšné pokusy a přežijí restart. Běžná odpověď na organizaci nečeká.

Souhrny jsou omezený pracovní přehled, nikoli úplný přepis. Model dostává dávku textu, několik kandidátních témat a zdrojové výtahy; u dlouhé zprávy označený začátek a konec. Opravy a mazání zneplatní dotčené souhrny a k obnově zařadí pouze omezenou nedávnou dávku tématu, nikoli celý archiv. Souběžný výsledek nad změněnými daty se zahodí. Osobní vzpomínky se automaticky nevytvářejí.

**Smazat vybrané zprávy** funguje nezávisle na automatice a provádí pouze měkké mazání: nastaví `messages.deleted_at`, původní obsah, vazby a přílohy zůstanou uložené. Označené zprávy se neukazují v historii, tématech ani nových exportech, nevracejí se z hledání a neposílají se AI; jejich přílohy nejdou stáhnout ani přes původní odkaz. Dotčené souhrny se zneplatní a zastaralý výsledek organizace se zahodí. Stejně funguje smazání celého rozhovoru, který se také skryje. Osamocená otázka či odpověď po částečném smazání výměny se neposílá jako kontext rozhovoru.

Dialog vysvětluje zachování příloh. Výchozí nezaškrtnutý checkbox nabízí měkké smazání souvisejících uložených vzpomínek; ty se skryjí a přestanou používat. Ponechané vzpomínky označí smazaný zdroj a při pozdějším vyčištění ztratí fyzickou vazbu na zprávu. Samostatné mazání vzpomínek v jejich editoru a výslovné zapomenutí touto změnou nejsou dotčené.

Tlačítko **Trvale vyčistit smazané zprávy (počet)** ukazuje celkový počet měkce smazaných zpráv v celé instalaci. Teprve samostatný potvrzovací dialog s počty zpráv, příloh a označených vzpomínek provede jejich tvrdé odstranění z aktuální databáze a disku. Při změně rozsahu je nutné potvrzení zopakovat. Fyzicky sdílený soubor zůstane, dokud ho používá jiná zachovaná příloha. Existující zálohy a exporty se nemění. Přehled smazaných zpráv ani tlačítko obnovení nejsou součástí rozhraní; před vyčištěním lze obnovu řešit jen ručním zásahem do databáze.

Nastavení je v `.local/config.json` s výchozími hodnotami v `config.defaults.json`, zadání modelu v `data/topic_organization.json`. Testy bez skutečných AI volání: `python -m unittest tests.test_topics tests.test_topics_http`, `node tests/test_topics.cjs`. Měření větší historie: `python scripts/benchmark_topics.py`, výsledek `test-output/topics-benchmark.json`. Zbývající implementaci a ověření shrnuje následující tabulka; podrobný seznam je ve FUTURE_WORK.

### Co ještě zbývá u organizace komunikace

Stav k 15. listopadu 2026: témata, hromadné ovládání a měkké mazání s trvalým vyčištěním jsou implementované. [FUTURE_WORK.cs.md](FUTURE_WORK.cs.md) obsahuje zbývající úkoly a ověření; popis hotových funkcí zůstává zde v README.

| Oblast | Aktuální stav |
| --- | --- |
| Automatické časové rozdělení na setkání, jejich opravy a slučování | Zbývá implementovat; dnešní uložené rozhovory se takto samy nevytvářejí. |
| Jednotné pohledy Právě teď / Historie / Rozhovory / Témata / Paměť | Částečně: existuje živý chat, historie s tématy a editor paměti; cílové sjednocení zbývá. |
| Navázání na konkrétní starší zprávu a samostatný dočasný režim bez dlouhodobé paměti | Zbývá implementovat; navázání na celé téma již funguje. |
| Hlasové a textové povely měnící přiřazení a slučování témat | Zbývá implementovat; nyní se změny provádějí tlačítky a checkboxy. |
| Strukturovaná rozhodnutí, otevřené otázky, původ a platnost jednotlivých tvrzení | Zatím jeden textový souhrn a pokyny pro model; samostatný datový návrh zbývá. |
| Sémantické hledání, synonyma a cílené načítání delších původních pasáží | Dnes místní fulltext a omezené výtahy; potřebu a podobu rozšíření je nutné ověřit. |
| Skutečná kvalita třídění a souhrnů, čerpání ChatGPT a vizuální kontrola rozhraní | Zbývá ověřit v reálném provozu. Automatické testy skutečný model nevolaly a vzhled nebyl ověřen v prohlížeči. |

Automatické ověření dokončené části: 118 Python testů ve vybrané sadě a všech 88 JavaScriptových testovacích souborů prošlo. Místní benchmark použil 100 000 zpráv a 10 000 vzpomínek; nejde o měření celé aplikace s AI, TTS a běžným zálohováním ani o záruku její kapacity. Výsledky jsou v `test-output/topics-benchmark.json`, logy v `logs/soft-delete-*.log`. Pro načtení nové verze restartuj server a obnov stránku.

### Volně formulované místní povely přes model

Volba **Rozumět volně formulovaným místním povelům pomocí modelu rozhovoru** v nastavení modelu je výchozí zapnutá (`localCommandsLLM`). Nejprve se zkoušejí současné místní fráze. Při neshodě dostane vybraný model otázku, kontext a strukturované nástroje pro dostupné zapnuté události. Pokud má místní model Ollama přístup i k Home Assistantu, probíhá první výběr ze společné nabídky v samostatném kroku. Například „už se přestaň vrtět“ může vybrat zastavení tance, zatímco otázka „proč lidé tancují?“ má dostat běžnou odpověď. Při nejasném záměru nebo cíli se má model doptat.

Nabídka se při každé otázce sestavuje přímo z definic událostí, bez samostatného seznamu povolených akcí. V **Reakcích na události** má každá položka přepínač **Povolit modelu vyvolat tuto událost** (`modelCallable`) a upravitelný **Význam události pro model (anglicky)** (`modelDescription`). Výchozí hodnoty zpřístupňují uživatelské povely, včetně fotoaparátu, opakování odpovědi a zastavení řeči; automatické události jako nečinnost, čekání, mluvení, chyba nebo zamítnutí jsou pro model vypnuté. Událost musí být také zapnutá, mít alespoň jednu frázi v komunikačním jazyce a dostupnou obsluhu ve stránce odesílající otázku. Fráze jsou pro model příklady, takže může použít i významově shodnou obměnu. U vlastní události se při prázdném popisu použije její název. Starší definice převezmou chybějící modelová pole z distribučních výchozích hodnot podle systémové funkce; explicitní vypnutí, prázdné popisy a vlastní nastavení zůstávají zachované. Model vrací skutečný identifikátor, nikoli text povelu k opětovnému porovnání; server ověřuje identifikátor, argumenty a aktuální dostupnost.

Potvrzovací texty místních akcí i uložení a zapomenutí vzpomínky pocházejí pouze z odpovědí příslušné události. Prázdný seznam textů nepřidává žádné náhradní potvrzení; přiřazená zvuková reakce nebo animace může proběhnout i bez textu.

Model může výslovně požadovaný údaj formulovat stručněji nástrojem pro uložení vzpomínky. Přesný místní povel pro uložení dál zapisuje doslovný text. Systémová událost **Zapomenout vzpomínku** má vlastní fráze, odpovědi a animace; výchozí je krátké potvrzení a přikývnutí. **Miko, zapomeň, mám rád astronomii** odstraní místně jedinou přesně odpovídající vzpomínku (bez rozlišení velikosti písmen a diakritiky). Při jiné formulaci nebo překlepu může model vybrat významově odpovídající ID. Má-li více možných cílů, má se zeptat; jedna akce nikdy nemaže celý seznam.

Pro výběr vzpomínky k zapomenutí se při zapnutém používání paměti může modelu předat omezený výběr nejvýše 23 kandidátních a nedávných vzpomínek po 1 000 znacích. To je navíc k běžnému výběru relevantních vzpomínek. Při vypnutém používání paměti se katalog nepředává a modelový nástroj pro zapomenutí není dostupný; přesné místní zapomenutí a ruční správa fungují dál. Zapomenutí nemaže původní zprávy, souhrny, exporty ani zálohy a stejné údaje mohou zůstat v kontextu aktuálního chatu.

Změny paměti a text potvrzení se zapisují společně v jedné transakci. Hudbu a naslouchání provede pouze stránka, která otázku odeslala; server čeká na její potvrzení. Jednorázové převzetí brání opakování při pollingu a přerušení ruší dosud neprovedenou akci. Již zahájenou operaci nelze přerušením vzít zpět. Při chybě, zamítnutí či chybějícím potvrzení nevznikne úspěšná výměna a akce se automaticky neopakuje. Po úspěchu zazní nakonfigurovaná reakce a přehrají se její animace, bez druhého běžného předčítání.

Jedna modelová odpověď může vybrat nejvýše jednu místní akci; současnou směs místních akcí a nástrojů Home Assistanta server odmítne před provedením této dávky. Pro běžné otázky není další síťové rozhodovací kolo; nabídka nástrojů však zvětšuje vstup. Výslovně finální text se streamuje, neurčené průběžné komentáře se zadrží do ověření dokončené odpovědi. Home Assistant a tvorba souhrnů mohou dál vyžadovat vlastní požadavky. Přístup ke zvukovým zdrojům podléhá oprávněním prohlížeče. Pokud vybraný model nástroje nepodporuje, vypni tuto volbu; přesné místní povely zůstanou funkční. Významy systémových akcí a pokyny modelu jsou v `data/local_tools.json`, vlastní názvy a fráze zůstávají v konfiguraci událostí.

Ověření: `python -m unittest tests.test_local_tools tests.test_backend tests.test_event_reactions`; `node tests/test_chat_frontend.cjs`, `node tests/test_event_reactions.mjs`. Testy používají simulovaný model a prohlížeč; skutečná spolehlivost volných formulací a prodleva vyžadují ověření při používání.

## Automatická úspora prostředků a oznámení Windows

V **Nastavení → Úspora prostředků** zvol **Vypnuto** (výchozí), **Automaticky ve Windows** nebo **Trvale úsporný režim**. Volba se ukládá jako `resourceMode` do `.local/config.json`. Automatika nezávisí na fokusu Firefoxu: každé 3 sekundy sleduje zátěž jiných procesů přes nativní čítače Windows. Výchozí podmínky jsou nejméně 60 % 3D zátěže nebo 85 % celkového CPU při jiné aplikaci v popředí po dobu 6 sekund, případně méně než 768 MiB volné VRAM NVIDIA. Spotřeba CPU při jiné aplikaci v popředí je odhad zátěže počítače, nikoli přesné přiřazení spotřeby této aplikaci. Procesy Miky a jejich potomci se z detekce 3D vylučují; běžné prohlížeče a systémová plocha se výchozím seznamem ignorují.

Do **Hry, které mají vždy dostat přednost** lze zadat názvy `.exe`, každý na samostatný řádek (`resourceGames`). Jejich běh spouští úsporu při nejbližší kontrole i bez vysokého vytížení. U zadané hry nebo procesu rozpoznaného podle 3D zátěže se prostředky neobnovují během menu, načítání ani Alt+Tab: čeká se na ukončení procesu a poté na nastavenou dobu klidu (výchozí 45 sekund). Bez dostupných GPU čítačů zůstávají funkční zadané hry a CPU; měření volné VRAM vyžaduje dostupnou NVIDIA NVML. Automatika je reakce na měřenou zátěž, nikoli záruka, že hra nikdy nenarazí na nedostatek paměti. Selhání přidělení paměti při hlasovém zpracování vyvolá v automatickém režimu okamžité pozastavení a následný úklid, bez automatického opakování neúspěšného požadavku.

Úspora zastaví naslouchání, hlasové přehrávání, hudební analýzu a přípravu zvukových projevů, přeruší pracovní procesy Whisperu a XTTS a uvolní hlasové modely. Avatar ztratí svůj WebGL kontext řízeně, pokud to prohlížeč podporuje, aby uvolnil také GPU textury a geometrii. CPU kopie postavy zůstává pro návrat; nejde o vypnutí celého Firefoxu ani záruku nulové spotřeby VRAM ovladače. Backend, uložená data a plánované připomínky pokračují. Po návratu se obnoví obraz a dříve zapnuté naslouchání. Whisper se připraví při obnovení naslouchání a vybraný hlas při zapnuté volbě **Povolit přehrávání hlasu**. Výslovné **Zastavit vše** během úspory zruší automatický návrat naslouchání.

Pracovní procesy Whisperu a XTTS jsou ve Windows chráněny samostatnými Job Objects s automatickým ukončením při zániku serveru. Ochrana se připojuje před spuštěním kódu pracovního procesu; zahrnuje také jeho potomky, například další Python spuštěný prostředím venv. Při pádu nebo násilném ukončení serveru je Windows ukončí i bez provedení aplikačního úklidu, takže nemohou dál držet hlasové modely ve VRAM. Pokud ochranu nelze připojit, pracovní proces se ukončí ještě před načtením modelu a požadavek ohlásí chybu. Ochrana funguje nezávisle na úsporném režimu; neukončuje prohlížeč ani jiné aplikace a neřeší závady grafického ovladače. Aktivuje se po restartu aktualizovaného serveru.

Dočasný stav před úsporou zůstává pouze v paměti stránky; nezapisuje se do konfigurace ani úložiště prohlížeče a nepřežije obnovení stránky. Po návratu se obnoví dříve běžící analýza hudby z mikrofonu nebo nativního zdroje a tanec podle aktuální volby. Skrytá stránka s obnovou hudby počká na zobrazení; sdílený zvuk vyžaduje kliknutí na **Spustit analýzu hudby** a nové potvrzení sdílení. Ručně spuštěná opakovaná animace začne znovu s plynulým náběhem. Kamera zůstává v paměti a odpočty náhodných animací a průpovídek se pozastaví. Rozmluvená odpověď, nahrávání ani jednorázové gesto se neobnovují. Změny nastavení a výslovné zastavení mají přednost před dočasným stavem; **Zastavit vše** zruší také návrat hudby a ruční animace.

**Doručovat připomínky přes oznámení Windows** (`nativeReminders`, výchozí vypnuto; mimo úsporu se zachovává hlasové doručení) doručuje stávající místní připomínky přímo z backendu i bez otevřené stránky. V úsporném režimu je tento způsob vynucený. Oznámení jsou tichá, mají obsah připomínky a po kliknutí otevřou místní aplikaci. Při prvním oznámení vznikne zástupce **Mika Local Assistant** v nabídce Start. Přijetí oznámení Windows označí připomínku za dokončenou v uloženém seznamu; neznamená to potvrzení přečtení uživatelem. Při chybě zůstává čekající a pokus se opakuje za 60 sekund. Nedostupnost se zobrazí v nastavení. Tlačítko **Otestovat oznámení Windows** ověří příjem systémem; viditelnost banneru závisí na oprávněních a režimu Nerušit. Povol Miku v prioritních oznámeních Windows, pokud mají bannery procházet během hry. Server musí běžet a počítač nesmí být uspaný; funkce nepřidává propojení s externím kalendářem.

V rozbalovací části **Automatická úspora prostředků** lze za běhu nastavit pět hlavních hodnot: **Doba trvání zátěže před úsporou** (`resourceEnterSeconds`, výchozí 6 s, rozsah 0–120), **Doba klidu před obnovením** (`resourceResumeSeconds`, výchozí 45 s, rozsah 0–600; nula obnoví funkce při nejbližší kontrole, obvykle do 3 s), **3D zátěž GPU jiné aplikace** (`resourceGpuPercent`, 60 %, 1–100), **Celková zátěž CPU** (`resourceCpuPercent`, 85 %, 1–100) a **Minimální volná VRAM** (`resourceMinFreeVramMiB`, 768 MiB, 0–65536). Hodnoty se ukládají do `values` v `.local/config.json` a použijí při příští kontrole bez restartu. Pro méně časté spouštění zvyš dobu čekání a prahy CPU/GPU, případně sniž rezervu VRAM; nula vypne pouze spouštění nedostatkem volné VRAM. Čekání platí i pro nízkou VRAM, ale ne pro zadané hry a selhání přidělení paměti. Změna prahů neruší čekání na ukončení již rozpoznané GPU aplikace.

Interval kontrol a ignorované procesy zůstávají v pokročilé sekci `resourceMonitor`; jejich změna vyžaduje restart serveru. Stávající osobní prahy a doba klidu v této sekci zůstávají výchozími hodnotami, dokud je nepřepíšeš v nastavení. Doba klidu je nastavitelná za běhu i během čekání na obnovení; kratší hodnota může způsobit častější uvolňování a načítání modelů při kolísající zátěži. Po aktualizaci kódu restartuj server a obnov stránku.

Diagnostika úsporného režimu se automaticky ukládá do `logs/resource-saving.jsonl`, po jednom JSON záznamu na řádek. Každý záznam obsahuje místní čas s časovým posunem, PID serveru a identifikátor jeho běhu. `saving_started` označuje zapnutí úspory, `resources_released` skutečné dokončení uvolnění prostředků a `saving_ended` úspěšné povolení jejich obnovení, včetně délky úspory a doby klidu. Záznam obsahuje důvod (`application`, `cpu`, `game`, `gpu`, `manual`, `memory` nebo `monitor`), naměřené hodnoty, aktuální prahy a názvy/PID souvisejících rozpoznaných her a GPU aplikací. Nedostatek volné VRAM se od selhání alokace odlišuje pomocí `source` a události `allocation_failure`. Log eviduje také změny důvodu a režimu, chyby měření a jejich odeznění; běžné kontroly každé tři sekundy jej nezaplňují. `monitor_started` a `monitor_stopped` rozlišují spuštění a řádné ukončení monitoru; ukončení během úspory není vydáváno za obnovení hlasu. Při pádu procesu může závěrečný záznam chybět. Soubor přežije refresh i restart serveru, při velikosti přibližně 1 MiB se otočí a zachovají se tři starší soubory s příponami `.1` až `.3`. Text rozhovoru ani zvuk se do tohoto logu neukládají. Logování začne po restartu aktualizovaného serveru.

## Avatar

VRM/VRMA zůstává základem Miky; samotný tanec není důvodem ke změně formátu. Kostra VRM se už řídí také procedurálně s IK, takže VRMA klipy nejsou jediným zdrojem pohybu. Analýza hudby je oddělená od řízení avatara. Zbývající rozšíření tance jsou v [FUTURE_WORK.cs.md](FUTURE_WORK.cs.md).

**Podlaha** v nastavení vzhledu nabízí **Žádná / Podstavec / Podlaha / Vlastní podstavec**. Vpravo vedle výběru je **Barva podlahy**, společná pro vestavěný podstavec a podlahu. Barva reaguje okamžitě a ukládá se jako `avatarGroundColor`; u vlastního modelu je ovladač neaktivní, aby zůstaly zachované jeho původní materiály a textury.

U volby **Vlastní podstavec** se vedle uživatelských uploadů nabízejí přibalené modely z `web/assets/grounds/catalog.json`, které nelze smazat přes aplikaci. Distribuční katalog je zpočátku prázdný; přidáním samostatných GLB souborů a položek katalogu se nabídka rozšíří bez změny kódu. Lze nahrát více GLB souborů s vloženými texturami (nejvýše 50 MiB na soubor a 50 modelů v knihovně), vybrat je nebo s potvrzením smazat. Externí soubory a URL v modelech nejsou podporované. Model se automaticky zmenší či zvětší podle výšky avatara; jeho největší vodorovný rozměr při velikosti 1 odpovídá průměru vestavěného podstavce. Nášlapná výška se určuje svislým paprskem shora v bodě X=0, Z=0, nikoli podle nejvyššího bodu celého modelu. Zvýšené okraje tak zarovnání neovlivní. Pokud ve středu povrch chybí, model se nezobrazí a zobrazí se chyba. **Velikost podstavce**, **Natočení podstavce (stupně)** a **Výškový posun podstavce** umožňují doladění; výškový posun je násobek výšky avatara. Volba modelu a doladění jsou společné pro vlastní podstavce a ukládají se jako `avatarGroundModel`, `avatarGroundScale`, `avatarGroundRotation` a `avatarGroundOffset`. Nahrané modely zůstávají místní a jsou součástí záloh i obnovy.

Vestavěný nízký kruhový podstavec a širší podlaha s měkkým okrajem se přizpůsobují výšce avatara a zůstávají pod chodidly bez posunu postavy. Všechny varianty používají současné osvětlení a při zapnutých vržených stínech přijímají stín postavy; samy nezajišťují kolize ani neopravují klouzání nohou v animacích. Volba se ukládá jako `avatarGround` (`none` / `pedestal` / `floor` / `custom`), výchozí je `none`. Základní vzhled lze přepsat přes `values.avatarGroundAppearance` v `.local/config.json`; výchozí hodnoty jsou v `config.defaults.json`. Objekt obsahuje `color` (barva `#RRGGBB`, použitá při chybějícím explicitním `avatarGroundColor`), `pedestalRadius`, `pedestalHeight` a `floorRadius` (rozměry jako násobky výšky avatara). Prázdné přepsání zachovává výchozí vzhled.

Osvětlení a stíny byly dokončené a uživatelem přijaté 10. listopadu 2026. Další rozšiřování osvětlení, samostatné ovládání podlahového stínu ani nastavení podle avatara se nyní neplánují; prostředí je samostatný odložený námět ve FUTURE_WORK.

### Vlastní postavy a výběr

V sekci **Nastavení → Avatar** je knihovna postav:

1. Pomocí **Přidat vlastní postavy VRM** vyber jeden nebo více souborů `.vrm`.
2. V seznamu **Vybraná postava** zvol model. Načte se do náhledu a úspěšný výběr se uloží na server.
3. Použij **Zamávat**, **Přikývnout** nebo **Test pohybů a mimiky**. Test trvá asi sedm sekund:
   pravá ruka s úsměvem, levá ruka bez úsměvu a přikývnutí. Pro ústa spusť hlasovou ukázku v nastavení hlasu odpovědi.
4. **Smazat vybranou postavu** odstraní vlastní model a vrátí výběr k záložní postavě. Přibalené modely smazat nelze.

Pohled ve všech režimech ovládáš levým tlačítkem (otáčení), pravým tlačítkem (posouvání) a prostředním tlačítkem nebo kolečkem (přiblížení). Shift + levé tlačítko je vypnuté.
**Nastavení → Avatar - animace → Udržovat maximálně 30 FPS** snižuje zatížení procesoru omezením přepočtů avatara na 30 snímků za sekundu. Ve výchozím stavu je zapnuté. Po vypnutí se využije obnovovací frekvence monitoru. Změna platí ihned a ukládá se jako `avatarLimitFps` do `.local/config.json`; skrytý avatar zůstává v obou režimech pozastavený.

Při minimalizaci okna, přepnutí na jiný tab nebo odsunutí avatara mimo zobrazenou část stránky se vykreslovací smyčka úplně zastaví, bez pravidelného kontrolování. Uvolní se vykreslovací buffery a mapy stínů; model a jeho textury zůstávají připravené pro rychlý návrat. STT, TTS a přehrávání zvuku se tím nevypínají. Po návratu se obraz obnoví bez dohánění skrytého času. Samotná neaktivita okna animaci nepozastaví, takže Mika může běžet na druhém monitoru. Úplné překrytí jinou aplikací uspí obraz pouze tehdy, pokud prohlížeč nahlásí stránku jako skrytou; ve Firefoxu na to nelze spoléhat ve všech prostředích.

Při importu a načtení knihovna automaticky obnovuje chybějící vazby pojmenovaných tvarů úst, mrkání a očí. Pokud model nemá oční kosti, ale má všechny čtyři směry pohledu, zapne řízení očí pomocí tvarů a opraví jejich rozsahy. Chybějící tvary může převzít z jiného modelu v místní knihovně pouze při přesné shodě geometrie, pořadí vrcholů, topologie, UV a vah kostry; takto původní Zankou využije tvary z varianty experimental expressions. Opravenou variantu ponech v knihovně jako zdroj. Původní soubory i zálohy se zachovávají; odvozené soubory jsou v `.local/avatar-cache/` a po změně knihovny nebo `data/avatar-expression-aliases.json` se znovu připraví. Informace o modelu označí použití automatických oprav. Zcela chybějící tvary na neznámé geometrii se nevymýšlejí a zbývající omezení zůstávají uvedená ve varování.

**Natočení, přiblížení a posun používají jeden společný stav kamery pro všechny avatary. Natočení se zachovává při přepínání všech čtyř režimů záběru.**

Portrét používá jeden společný anatomický algoritmus bez pravidel podle jména modelu či individuálního ladění.
Ukotvuje oči do 54 % výšky obrazu odspodu i při uloženém šikmém natočení kamery.
Výchozí portrét má navíc odstup odpovídající třem běžným krokům kolečka směrem ven (přibližně o 17 % dál),
při zachování této výšky očí. Platí to i pro záložní portrét podle výšky postavy a portrét v automatickém režimu.
Výšku očí určují oční kosti, jsou-li dostupné; neutrální vrcholy ovlivněné mrkáním určují povrch obličeje
a oblast víček i tehdy, když kůže a vlasy sdílejí geometrii. Z této oblasti se odfiltrují ojedinělé extrémy.
Měřítko obličeje je menší ze vzdálenosti očí od krku a 90 % šířky oblasti víček. Výška záběru je alespoň
4,2násobek tohoto měřítka nebo 1,25násobek šířky ramen; šířka záběru je alespoň 115 % šířky ramen
nebo 165 % šířky oblasti víček. Šířka ramen se měří mezi začátky paží. Perspektivní výpočet zohledňuje
poměr stran panelu, uložené natočení a anatomickou hloubku kolem obličeje a ramen. Celková výška postavy,
obal celého účesu ani předchozí dodatečná rezerva pro velké účesy portrét neurčují.
Rozměrné účesy nebo doplňky mohou přesáhnout tento záběr zaměřený na obličej. Pokud není dostupná geometrie
mrkání, použijí se jako náhrada samotné oční kosti a následně proporce hlavy a krku. Bez použitelné geometrie
hlavy nebo kostí ramen zůstává původní záložní výpočet podle výšky postavy. Automatický režim používá stejný
portrét. Pro použití změn u existujících modelů stačí obnovit stránku; opětovný import není potřeba.

| Záběr | Přiblížení a posun | Reakce na animaci a hovor |
|---|---|---|
| **Portrét** | Dočasné | Další dlouhá animace nebo promluva v hovoru obnoví výchozí portrét. |
| **Celá postava** | Dočasné | Stejné akce obnoví výchozí celou postavu. |
| **Volné** | Ukládají se a obnoví se při návratu do režimu i po restartu. | Animace ani hovor záběr nemění. |
| **Automaticky** | Dočasné | Záběr se obnoví podle situace: dlouhá animace nebo hudba zobrazí celou postavu, hovor a klid portrét. |

Další dlouhá animace či promluva obnoví záběr i tehdy, když je jeho typ stejný jako předtím.
Pouhé otočení se zachová; dočasný zoom a posun se do další akce drží. Při přechodu mezi režimy se dočasné úpravy zahodí.
Přepnutí avatara zachovává natočení i společnou pozici a přiblížení režimu Volné. V ostatních režimech se
dočasný zoom a posun přenesou relativně k výchozímu záběru nového modelu, aby se zachovalo automatické rámování hlavy a ramen.
Pokud právě táhneš myší, situační přechod počká na uvolnění. Gesta doprovázející hovor nebo samostatné průpovídky se za dlouhou samostatnou animaci nepovažují.

V nastavení avatara lze upravit **Minimální délku animace pro obnovení záběru** (0–3600 sekund, výchozí 4 sekundy).
Práh určuje i dlouhé animace, které obnovují dočasný záběr v režimech Portrét a Celá postava.
Počítá se i opakování; nula povolí každou skutečnou animaci, ale samotný klidový stav obnovu nespustí.
Hodnota se ukládá v `.local/config.json` jako `avatarAutoMinDuration`.
V automatickém režimu zapnutá analýza hudby a pohyb podle hudby drží celou postavu i v tichých pasážích, nezávisle na intenzitě tance.
Aktivní hlasový rozhovor, příprava odpovědi, její přehrávání a ruční nahrávání mají přednost a volí portrét;
pouhé naslouchání před oslovením ani zachycený zvuk hudby nejsou rozhovor. Samostatná průpovídka hudební záběr nepřeruší.
Plynulé přechody trvají **2 sekundy**, návrat po skončení pohybu v automatickém režimu má prodlevu **2 sekundy**.
Celá postava má rezervu nad hlavou a pod chodidly; konkrétní klip přesto může vystoupit z běžného prostoru postavy.
Výchozí volba zůstává **Portrét**.

**Reset pozice** obnoví společnou kameru včetně natočení zepředu a odstraní uložené natočení i volný pohled pro všechny avatary.
Režim nemění: Portrét obnoví portrét, Celá postava i Volné obnoví celou postavu a Automaticky zvolí záběr podle aktuální situace (při tanci celou postavu, při hovoru nebo v klidu portrét).
V automatice tedy reset uprostřed tance neodskočí na portrét. **Návrat do klidu** dál ovládá pouze animace.

Do `avatarCamera` v `.local/config.json` se ukládá jeden společný směr kamery `direction` a samostatný volný pohled `free` (vzdálenost a cíl), nikoli dočasné záběry.
Smazání avatara společnou kameru zachová. Ukládá se pouze aktuální formát `direction` a `free`.
Změna velikosti okna zachovává volný i dočasně upravený pohled, výchozí rámování ostatních záběrů přizpůsobí novým rozměrům.

Podporované jsou samostatné binární VRM 0.x a 1.0, nejvýše 100 MiB na soubor a 50 vlastních modelů.
Soubory `.vroid`, FBX a běžné GLB bez VRM kostry nejsou podporované. Textury a buffery musí být uvnitř VRM;
modely s externími cestami či URL se odmítnou. Dostupnost výrazů, kvalita pohybů a náročnost vykreslování závisejí na modelu.
Při neúspěšném přepnutí zůstává předchozí model; při startu s nenačitatelnou uloženou postavou se zkusí záložní.
Použij model, jehož podmínky ti dovolují zamýšlené použití. Autor a licenční údaj z modelu se zobrazují u výběru.

Při načtení Mika automaticky zohledňuje rozdílné osy VRM 0.x a VRM 1.0. Vlastní gesta, klidová póza,
orientace dlaní a procedurální pohyby se přizpůsobí verzi modelu, aby spuštění paží u VRM 0.x ruce naopak
nezvedalo. Export vlastních gest do VRMA používá jednotné osy animace bez ohledu na verzi zdrojové postavy;
importované VRMA se převádějí pro cílový model samostatně, bez dvojí korekce.

Automatické umístění centruje tělo vodorovně i do hloubky podle pánve kostry, nikoli podle středu obalu
celé geometrie. Nesymetrické vlasy, oblečení nebo doplňky tak neposouvají tělo mimo střed výchozího záběru.
Před měřením se po korekci os přepočítají světové transformace celé hierarchie, aby zastaralé transformace
kostí nezvětšovaly obal modelu. Výška a úroveň podlahy se určují ze skutečných vrcholů včetně aktivních tvarů, nikoli z uložených obalů,
které mohou zahrnovat nepoužité rozsahy tvarů. Pokud jsou dostupné kosti hlavy a chodidel, ze záběru se vyřadí
oddělené geometrie celé nad hlavou plus 30 % vzdálenosti chodidla–hlava nebo pod chodidly minus 20 % této vzdálenosti.
Chybně odsazené oči nebo zatoulaná geometrie tak nezmenšují ani nesnižují viditelné tělo; názvy vyřazených
geometrií se vypíší do konzole prohlížeče. Geometrie zůstávají viditelné a jejich vady se neopravují.
Bez použitelné vzdálenosti hlavy od chodidel se do záběru započítají všechny geometrie. Uložený volný pohled a ruční posun kamery
se řídí pravidly záběru výše; pro jejich odstranění použij **Reset pozice**.
Obě korekce fungují při každém načtení, nemění původní soubor a nevyžadují opětovný import;
po aktualizaci aplikace stačí obnovit stránku. Neopravují chybné přiřazení kostí ani jiné vady konkrétního modelu.

Modely zůstávají lokálně v `.local/files/`, jejich metadata jsou v tabulce `avatar_models` a výběr v `config.json` jako `avatarModel`.
Neodesílají se do LLM. Jsou zahrnuté do denních záloh a obnovy stejně jako přílohy; opakované zálohy neduplikují stejný obsah.
Smazání modelu z knihovny nemaže starší uchovávané zálohy, které ho ještě obsahují.
Uložený výběr se načte při otevření rozhovoru; druhá již otevřená karta ho převezme až po obnovení.

Ověření: `python -m unittest tests.test_avatar_library`; `node tests/test_avatar_library_ui.mjs`.

Avatar se vykresluje lokálně pomocí Three.js a three-vrm. Dodaný VRM model má asi 11 MB;
při běžném spuštění není potřeba npm ani externí 3D služba. Postava nabízí portrét i celou figuru,
mrkání, klidové pohyby, přikývnutí a zamávání. Vypnutí avatara pozastaví jeho vykreslování.
Potvrzená startovací fráze spustí zamávání pravou rukou a úsměv. Přijatá hlasová otázka
spustí zamávání levou rukou s neutrálním výrazem; stejnou levou rukou reaguje ukončovací fráze.
Pokud oslovení i otázka přijdou v jednom úseku, gesta proběhnou postupně. Neoslovená řeč mimo otevřený rozhovor je nespouští.
Gesta čekají na potvrzení lokálním Whisperem po pauze, nejde o průběžnou detekci oslovení uprostřed nahrávky.
Tato potvrzovací gesta jsou nezávislá na klidových pohybech a na volbě výrazů podle emoji.
Pohyb úst vychází z amplitudové obálky přehrávaného WAVu asistenta, respektuje pauzu, posun i větnou frontu.
Každý hlasový WAV má před řečí nastavitelnou rezervu ticha, výchozí hodnota je 125 ms. To poskytne přehrávači a zvukovému zařízení čas
na rozběh a omezuje useknutí prvního slova při spouštění jednotlivých vět. Původní zvukové vzorky se neořezávají;
délka WAVu i animace úst zahrnují toto úvodní ticho. Na konkrétním headsetu je potřeba výsledek ověřit poslechem.
Nejde zatím o přesné rozpoznávání hlásek; mikrofon pohyb úst neřídí.

Emoji v odpovědi a běžné textové smajlíky (`:)`, `:-(`, `;-)` apod.) se nečtou nahlas.
V textu chatu zůstávají. Známé smajlíky během přehrávání vyvolají úsměv, smutek, hněv,
překvapení, klidný výraz nebo mrknutí. Emoji bez přiřazení se pouze vynechají z hlasu.
Poloha výrazu se odhaduje z polohy smajlíku v úseku; nejde o přesné časování ke slovům.
Samotný smajlík se přehraje jako 1,6 s tichý úsek s výrazem. Pauza či zastavení výrazy vypne.
Volba **Výrazy obličeje podle smajlíků v odpovědi** je v **Nastavení → Avatar - animace**, výchozí stav je zapnuto a ukládá se společně s dalšími volbami.

Přiřazení lze upravit v **Nastavení → Avatar - animace → Přiřazení smajlíků v odpovědi**: přidat smajlíky oddělené mezerami, vybrat výraz a systémovou nebo nahranou VRMA animaci, vypnout položku nebo ji s potvrzením smazat. Změny se ukládají automaticky. Tlačítkem přehrání vedle animace lze přímo vyzkoušet její náhled. Výchozí 👋 spouští mávnutí a 🤷 pokrčení ramen; podporovány jsou varianty odstínu kůže a pohlaví. Gesta se časují přibližně podle řeči, neopakují se při každém snímku a při obsazeném avataru se přeskočí. Pauza gesto zastaví. Uživatelský seznam `emojiMappings` v `.local/config.json` nahrazuje výchozí seznam z `config.defaults.json`, včetně prázdného seznamu.

Model `VRM1_Constraint_Twist_Sample` v1.0.1: © 2022 pixiv Inc.,
[zdroj](https://github.com/pixiv/three-vrm/blob/dev/packages/three-vrm/examples/models/VRM1_Constraint_Twist_Sample.vrm),
[licence VRM 1.0](https://vrm.dev/licenses/1.0/). Licenční metadata jsou součástí souboru `web/assets/avatars/avatar.vrm`.
Přibalené postavy jsou ve `web/assets/avatars/` a jejich seznam určuje `catalog.json`. Další samostatné VRM soubory a položky katalogu rozšíří nabídku bez změny aplikačního kódu. Položka `builtin` zůstává záložní; další položky mají stabilní ID `builtin-…`. Uživatelské uploady zůstávají v uživatelské knihovně. Licenční metadata katalogu nejsou potvrzením prověřeného oprávnění k redistribuci.
Budoucí výchozí pozadí, animace VRMA a nahrávky zvukových reakcí mají vyhrazené adresáře `web/assets/backgrounds/`, `web/assets/animations/` a `web/assets/sounds/`, každý s prázdným `catalog.json` a dokumentací. Katalogy jsou napojené na knihovny a HTTP cesty k prostředkům. Položky z katalogů se nabízejí vedle uploadů jako prostředky jen ke čtení. Příprava konkrétního výchozího obsahu a vyřešení licencí zůstává ve `FUTURE_WORK.cs.md`.
Licence knihoven jsou součástí `web/vendor/avatar.bundle.js.LEGAL.txt`.
Při změně zdrojů avatara spusť `npm ci` (poprvé) a `npm run build:avatar`; aplikace používá hotový lokální balíček.

Ověření nastavení a rozmístění ovládání bez skutečného prohlížeče: `node tests/test_settings_view.cjs`.
Ověření klidových paží a zamávání na kostře dodaného modelu: `node tests/test_avatar_pose.mjs`.

### Tanec avatara podle živé hudby

Implementováno v rozhovoru: místní analýza hudby ze tří zdrojů (mikrofon, sdílený zvuk a Windows WASAPI),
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

#### Hotové funkce a pohyby při tanci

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

#### Krátké taneční odpovědi a výdrže

Mika nyní občas předvede dva krátké akcenty ramenem a paží na jedné straně a v následujícím levopravém páru je zopakuje na druhé straně o něco výrazněji. Při další takové sestavě začne opačnou stranou. Mezitím pokračuje běžný tanec; nejde o reakci na uživatelovo gesto ani rozpoznání hudební fráze.

Samostatně občas přibližně na jednu dobu podrží aktuální pózu paží a trupu. Náběh i uvolnění jsou plynulé, hlava a pohled zůstávají samostatné a nohy, pánev i podřepy dál pracují v rytmu. Při zeslabování tance se zeslabí i zachycená póza; přednostní akce ji uvolní. Slabý pohyb, nejistý rytmus nebo klidná pasáž nespouštějí nové výdrže. Vzhled obou doplňků ještě čeká na uživatelské posouzení.

V `web/dance-motifs.json` sekce `phrasing.response` určuje opakování odpovědi: `everyPairs: 8`, první začátek `afterPairs: 4`, sílu `amplitude: 0.07` a zesílení odpovědi `answerGain: 1.15`. Sekce `phrasing.hold` má `everyPairs: 16`, první začátek `afterPairs: 10` a délku `beats: 1`. Páry používají zvolený rytmus tance, délka výdrže se počítá v beatech aktuálního tempa pohybu. Nulové `everyPairs` vypne odpovídající doplněk; prázdná nebo chybějící sekce jej také vypne. Po změně katalogu sestav balíček avatara a obnov stránku.

#### Jak se pohyby skládají a přizpůsobují hudbě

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

Třetí zdroj **Zvuk počítače přes Windows (WASAPI)** funguje, i když jsou Mika i hudba ve Firefoxu.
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
Zbývající rozšíření a ověření sleduje [FUTURE_WORK – Rozšíření a ověření tance podle živé hudby](FUTURE_WORK.cs.md).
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

## Připojení ChatGPT a první odpověď

### Aktuální informace z internetu

U **ChatGPT** je volba **Povolit hledání aktuálních informací na internetu** výchozí zapnutá
v **Nastavení → AI model a chat (LLM)** a ukládá se společně s ostatním nastavením. Pro novou otázku aplikace
předá modelu nástroj `web_search`; model rozhoduje o jeho použití podle otázky. Instrukce požadují
vyhledání aktuálních informací, například předpovědi počasí, zpráv, cen nebo otevírací doby.
Do kontextu se předává i aktuální místní datum a čas. U počasí je potřeba určit město nebo obec.

Při vyhledávání se objeví **Hledám na internetu…**. Když služba vrátí citační údaje, Mika zobrazí
klikatelné odkazy v seznamu **Zdroje** pod odpovědí. Text se zobrazuje průběžně a při zapnutém
průběžném čtení může hlas začít už během psaní odpovědi. Zdroje se doplňují, jakmile dorazí.
Pokud model vloží odkaz přímo do textu, Mika může podržet část od tohoto odkazu, aby z ní po
doručení citačních údajů odstranila duplicitní odkaz.
Webové vyhledávání běží na straně OpenAI přes stejné připojení a předplatné,
aplikace nezakládá další placenou službu a nepoužívá žádný API klíč jako náhradní fakturaci.
Funkčnost byla ověřena skutečným požadavkem přes připojený účet a model `gpt-6.1-sol`.
Podpora dalších modelů a limity se mohou lišit; při odmítnutí nástroje se zobrazí chyba místo tichého
přechodu na neověřenou odpověď. Volbu lze vypnout pro běžný rozhovor bez vyhledávání.

Použití nástroje: [oficiální dokumentace OpenAI](https://developers.openai.com/api/docs/guides/tools-web-search).

U **Ollamy** je hledání výchozí vypnuté. Ve stejné sekci vyber místní model se schopností
`tools` a v části **Webové vyhledávání** nastav poskytovatele. Volbu potvrď tlačítkem
**Uložit nastavení vyhledávání**. ChatGPT má vlastní nezávislý přepínač.

- **DDGS** vybírá vyhledávač automaticky a funguje bez účtu a API klíče. U oblasti hledání
  můžeš zvolit **Automaticky podle jazyka rozhovoru** (Česko při češtině, globální oblast
  při angličtině), **Česko** nebo **Globální**. Balíček se instaluje při spuštění `setup.cmd`.
  [Dokumentace DDGS](https://pypi.org/project/ddgs/).
- **Hledání vypnuto** vypne webový nástroj pro místní model.
- **Ollama Web Search** vyžaduje [API klíč Ollama](https://ollama.com/settings/keys), který Mika
  chrání účtem Windows. Služba může vyžadovat kredity nebo předplatné. Při ověření 27. listopadu
  2026 vrátil účet bez kreditů HTTP 402. [Dokumentace Ollama Web Search](https://docs.ollama.com/capabilities/web-search).

Mika pošle krátký dotaz vytvořený modelem a předá modelu až pět výsledků. Model je zpracuje
místně. Mika zobrazí průběh hledání a odkazy připojí v seznamu **Zdroje** pod odpovědí i v historii.
Jestliže hledání selže, Mika zobrazí důvod u otázky.

Fungování DDGS uživatel potvrdil při běžném používání Miky. Při živé zkoušce vrátilo odkazy
na ČHMÚ a Zoo Praha. Pro vlastní zkoušku můžeš napsat „Vyhledej na webu dnešní otevírací dobu
Zoo Praha a uveď odkaz na zdroj.“ Pod odpovědí se po úspěšném hledání zobrazí seznam zdrojů.
Další možný poskytovatel je [SearXNG](FUTURE_WORK.cs.md#-searxng-jako-další-poskytovatel-webového-vyhledávání).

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

1. Pokud běží stará verze serveru, ukonči ji Ctrl+C. Znovu spusť `start.cmd` a obnov stránku (případně Ctrl+F5).
2. V části **Odpověď od ChatGPT** klikni **Continue with ChatGPT**.
3. V okně OpenAI se sám přihlas svým účtem Plus a zkontroluj povolení pro aplikaci **Hlas Local**.
   Kromě přihlášení musí být povoleno **čerpání předplatného ChatGPT**. Není potřeba vkládat API klíč ani kupovat kredity.
4. Po přesměrování zpět do aplikace se načtou modely dostupné pro tvůj účet. Vyber model.
5. Napiš otázku do pole **Tvoje otázka** a klikni **Odeslat otázku** (nebo Ctrl+Enter).
6. Odpověď se zobrazuje postupně. Další otázka dostane historii tohoto rozhovoru.
7. Po hlasovém přepisu se text převezme do prázdného pole otázky. Lze také kliknout **Použít poslední přepis**.
   Text můžeš upravit a odešle se až tlačítkem **Odeslat otázku**.

Připojení používá společné limity předplatného, nevytváří novou zásobu používání.
Nemá přístup k existujícím chatům a vzpomínkám v ChatGPT. Místní připomínky, nástroje Home Assistanta a webové vyhledávání popisují samostatné kapitoly tohoto README.
Modely se načítají z účtu; žádný placený API klíč ani alternativní účtování se automaticky nepoužije.
Dostupnost čerpání předplatného lze definitivně ověřit až přihlášením uživatele a první skutečnou odpovědí.

**Nový rozhovor** založí nový uložený chat. Historie přežije restart serveru.
Při změně účtu nebo odhlášení se založí nový aktivní chat; staré místní rozhovory se nemažou a nejsou oddělené podle účtu OpenAI.
Nedokončené a chybové výměny se archivují, ale neposílají modelu jako hotová historie. Podrobnosti jsou výše v části o úložišti.

## Uložení přihlášení

Připojení (včetně stabilního ID této instalace, účtů a obnovovacích tokenů) je v `.local/connections.dpapi`,
šifrované Windows DPAPI pro aktuálního uživatele Windows. Složka `.local` je v `.gitignore` a server ji neservíruje.
Přístupové a obnovovací tokeny se neposílají frontendovému JavaScriptu a neukládají se do localStorage ani logů.
Soubor nelze jednoduše přenést na jiného uživatele nebo počítač; nesdílej jej.
Jednotlivé uložené účty/workspaces lze vybrat před opětovným přihlášením; jejich registrace a tokeny jsou oddělené.
**Odhlásit připojení** se pokusí zrušit obnovitelnou relaci u OpenAI a vymaže lokální tokeny.
Pokud síťové odhlášení selže, aplikace to oznámí a můžeš připojení odpojit v nastavení ChatGPT.

## Hlas odpovědi

Audio odpovědí se záměrně automaticky neukládá do souborů, SQLite ani záloh. Při novém čtení uložené odpovědi se TTS vytvoří z jejího textu podle aktuálního hlasu a nastavení. Přehrávač a fronta vět drží zvuk dočasně v paměti; ruční stažení WAV zůstává možné. Toto rozhodnutí z 6. listopadu 2026 zachovává účinek pozdějšího ladění hlasů.

**Hlasitost rozhovoru** v sekci Hlas odpovědi (TTS) ovládá odpovědi, opakované čtení i ukázky hlasu (výchozí 100 %).
**Hlasitost průpovídek** v sekci Spontánní průpovídky platí automaticky pro průpovídky i jejich náhledy (výchozí 50 %).
Obě hodnoty se ukládají na serveru, fungují i během přehrávání a mají rozsah 0–100 %; nula ztlumí zvuk. Systémovou hlasitost nemění.

Pod rozhovorem je **Hlas odpovědi**. TTS běží lokálně: Piper na CPU, volitelné XTTS-v2 na NVIDIA GPU.
Ani jeden neodesílá text do cloudového TTS ani nespotřebovává API kredity; Piper nespotřebovává VRAM.
Standardní instalace stahuje ženské hlasy **Kasandra** (čeština, medium) a **Amy** (angličtina, medium) do `models/piper`. Jsou výchozími hlasy příslušných jazyků; uložený vlastní výběr zůstává zachovaný.

1. Restartuj server po aktualizaci a obnov stránku Ctrl+F5.
2. Vyber hlas a klikni **Poslechnout ukázku**. Porovnej oba hlasy a případně uprav rychlost (0,5×, 0,7×, 0,85×, 1×, 1,15×, 1,3× nebo 1,5×).
3. Po odpovědi ChatGPT klikni **Přečíst poslední odpověď**.
4. Volitelně zapni **Automaticky číst nové odpovědi odeslané z této karty**.
   S výchozí volbou **Začít číst průběžně po větách** se čtení spustí už po první dokončené větě a přípravě jejího zvuku.
   Bez této volby se čeká na celou odpověď. Historie po obnovení stránky se automaticky nepřehrává.
5. **Zastavit hlas** zastaví přehrávání nebo zruší čekání na připravovaný zvuk.
   Před novým nahráváním, odesláním další otázky a založením nového rozhovoru se hlas zastaví.
6. Zvuk můžeš přehrát znovu ovladačem přehrávače nebo ručně uložit jako WAV.

Pokud prohlížeč nepovolí automatické spuštění zvuku, klikni na ▶ v přehrávači.
Vybraný hlas se tiše načítá předem při otevření stránky a při změně hlasu, takže se načítání modelu může
překrýt s nahráváním nebo čekáním na LLM. V paměti zůstává jediný model. Pokud čtení začne před dokončením
načítání, počká na stejný zámek syntézy; při selhání přednačtení se model načte běžně při syntéze.
Načítání modelu se měří odděleně od syntézy. Bezprostředně po spuštění nebo změně hlasu může čtení stále zdržet.
Rušení čekání nezastaví již běžící výpočet na CPU, ale jeho výsledek se nepřehraje. Pokud zkusíš nový hlas příliš rychle,
aplikace oznámí, že předchozí se ještě připravuje.
Mika čte jednořádkové bloky kódu. Víceřádkové bloky při průběžném čtení přeskočí a při syntéze celého
textu v jednom kuse je nahradí větou „Ukázka kódu je v textu.“ Text v historii se při předčítání nemění.
Z viditelné webové adresy Mika přečte jen název hostitele, například `www.auto.cz` z adresy
`https://www.auto.cz/nakup?test=1`. Platí to pro adresy HTTP(S), adresy s `www.` i holé domény.
U odkazu čte jeho viditelný popisek, případnou adresu v popisku zkrátí stejně jako adresu v běžném textu.
Cíl odkazu, adresu obrázku a seznam zdrojů pod odpovědí nečte. Při průběžném čtení zůstává adresa v jednom úseku. Tečky v názvu hostitele vysloví jako „tečka“ nebo „dot“ podle jazyka.
Okolní větná interpunkce zůstává dostupná pro dělení. Rozpoznání holých domén je heuristické;
samostatné běžné názvy souborů jako `README.md` a `config.defaults.json` se nadále čtou.
Limit jednoho čtení je 16 000 znaků. Zvuk se vytváří v paměti, na disk se uloží až tlačítkem pro uložení.
Rytmus a přirozenost těchto výchozích hlasů posuď poslechem. Průběžné čtení vytváří samostatné úseky;
mezi nimi mohou být drobné mezery a intonace nemusí být tak souvislá jako u celé nahrávky.

### Výběr hlasů XTTS-v2 přímo v aplikaci

V **Nastavení → Hlas odpovědi** jsou vedle hlasů Piperu položky **XTTS · Ana Florence**, **XTTS · Barbora MacLean** a další
vestavěné hlasy. Katalog obsahuje 58 mluvčích pro češtinu i angličtinu; nabídka respektuje jazyk komunikace.
Vyber hlas a klikni **Poslechnout ukázku**. Volba se ukládá stejně jako u Piperu, včetně jazykového profilu.
Stejný hlas pak používají odpovědi, opakované čtení historie i průpovídky. Rychlost, zastavování přehrávání
a pohyb úst zůstávají ve společné hlasové frontě.

XTTS se tiše přednačítá po obnovení uložené volby hlasu a při ručním výběru.
Příprava načte model a provede krátký tichý zahřívací výpočet stejnou cestou jako syntéza řeči,
jednou za běh procesu. Zahřívací zvuk se zahodí a nikdy se nepřehrává ani neukládá. První příprava může trvat
přibližně minutu; průběh i chyby jsou vidět pod přehrávačem. „XTTS je připravené“ se objeví až po dokončení přípravy.
Při dřívějším spuštění přehrávání se na přípravu stále může čekat. Jeden oddělený místní proces drží model na GPU
a přepíná mluvčí bez opětovného načítání nebo opakování úspěšného zahřátí.
Přehrávání sdílí probíhající požadavek na přípravu a ukazuje čekání na přípravu místo syntézy.
Zastavení zruší toto čekání přehrávání; příprava na pozadí může normálně doběhnout. Pokud skutečná řeč začne bez
přednačtení, inicializuje model přímo a před požadovaný text nevkládá samostatný tichý zahřívací výpočet.
Při návratu na Piper se proces XTTS ukončí a uvolní GPU paměť. Probíhající syntéza se nejprve dokončí;
zastavení přehrávání zahodí její výsledek a další frontu. Při syntéze celého WAV aktuální výpočet normálně doběhne.
Při streamování zvuku XTTS se po rozpoznání odpojení streamu jeho proces ukončí;
další požadavek může potřebovat nové načtení modelu. Společnou frontu textových úseků v obou režimech řídí prohlížeč.

**Nastavení → Hlas odpovědi** obsahuje dva nezávislé přepínače:

- **Rozdělovat souvětí po částech** (`splitSpeechClauses`, výchozí zapnuto) zapíná dělení na čárkách, uvozovkách,
  závorkách a podobných hranicích pro Piper i XTTS, včetně uložených odpovědí. Při vypnutí zůstávají konce vět
  a nastavený délkový limit s dělením na hranicích slov; nastavení minimální délky části souvětí nemá vliv.
- **Streamovat zvuk XTTS během generování** (`xttsAudioStreaming`, výchozí vypnuto) začne přehrávat
  po přijetí alespoň tří sekund zvuku nebo po dokončení kratšího úseku. U Piperu je neaktivní, ale uloženou volbu nemaže.

Streamování XTTS používá místní `inference_stream`, průběžně odesílané PCM/WAV pakety přes HTTP a plánování Web Audio
přes stávající přehrávač. Zachovává hlasitost, pozastavení a pokračování, zastavení, pořadí odpovědí i pohyb úst.
Úvodní ticho přidává jednou za textový úsek, nikoli za každý technický zvukový blok. Posouvání a opětovné přehrání
či stažení WAV je dostupné po přijetí celého úseku. Omezení automatického přehrávání může vyžadovat kliknutí na ▶.
Úsek je omezen na 64 MiB PCM; neúplný nebo neplatný stream oznámí chybu. Celkové limity i limity počtu připravených
úseků na odpověď nadále platí pro textové úseky. Úvodní zásoba zvuku pomáhá vyrovnat kolísání rychlosti syntézy.
Při dlouhodobě pomalejší syntéze může přehrávání stále čekat na další data. Piper nadále používá celé WAV.
U Piperu i XTTS ponechává Web Audio po celou odpověď připojený jeden výstupní stream a po každém textovém úseku
přehraje 125 ms ticha před přechodem na další úsek nebo uzavřením výstupu. Toto koncové ticho slouží pouze při přehrávání;
nevkládá se mezi technické bloky streamu ani do stahovaných WAV. Stávající úvodní ticho má výchozí délku 125 ms.
Ověření GPU a HTTP: `.venv\Scripts\python.exe scripts/check_xtts_stream.py`; používá dočasné nastavení, nepřehrává zvuk
a zapisuje pouze do `test-output/xtts-stream-check/`. Dne 9. listopadu 2026, RTX 3070: první zvuk za 1,675 s,
7 paketů, celkové generování 10,583 s pro 6,511 s zvuku, po samostatném načtení a zahřátí modelu.

**Čísla se znaménky:** vstup do TTS převádí `-10`, `−10` a `+5` na vyslovená znaménka podle jazyka hlasu
(česky „mínus“/„plus“, anglicky „minus“/„plus“). Platí to na začátku textu, po bílém znaku nebo
otevírací závorce, pokud po znaménku bezprostředně následuje číslice. Piper i oba režimy XTTS používají
stejnou přípravu; zobrazené a uložené odpovědi se nemění. Rozsahy jako `10-15`, datumy a značky odrážek
Markdownu se za znaménka nepovažují. Překlady jsou v `data/tts-symbols.json`.

**Výslovnost zkratek:** Piper i oba režimy XTTS používají slovník `data/tts-abbreviations.json`
s oddělenými českými a anglickými přepisy. Výchozí slovník obsahuje 34 běžných převážně technických
zkratek, například `GPU` → „dží pí jú“, `CPU` → „sí pí jú“ a `USB` → „ú es bé“ v češtině.
Nahrazují se pouze celé známé zkratky s přesnou velikostí písmen; neznámé zkratky, malé `gpu`
a zkratky uvnitř delších slov či identifikátorů zůstávají beze změny. Obor textu se neodhaduje.
Zobrazené a uložené odpovědi se nemění. Slovník lze doplňovat nebo měnit bez úprav kódu;
změny dat se načtou při dalším generování řeči. Prázdný slovník jazyka převod vypne.
Fonetické přepisy jsou pomůcka pro syntézu; výslednou výslovnost je potřeba ověřit s vybraným hlasem.

**Jednotky, rozsahy a rovnice:** oba enginy před syntézou rozepisují známé značky jednotek včetně předpon SI,
součinů, podílů a mocnin (`km/h`, `mg/mol`, `µg/m³`, `m/s²`). České tvary rozlišují jednu, dvě až čtyři,
ostatní celá a desetinná čísla; anglické tvary jednotné a množné číslo. Předpony rozlišují velikost písmen:
`mg` je miligram a `Mg` megagram. Katalog předpon vychází z [tabulky BIPM](https://www.bipm.org/en/measurement-units/si-prefixes/).
Značky, skloňované názvy, aliasy, názvy předpon, čtení operátorů a kontextové nápovědy jsou v `data/tts-notation.json`.
Katalog lze rozšiřovat bez změny aplikačního kódu; neznámé jednotky zůstávají beze změny.
Datové jednotky zahrnují bajty (`B`) a bity (`b`, `bit`) s předponami SI: `24 GB` se čte
„24 gigabajtů“, `24 Gb` jako „24 gigabitů“ a `100 Mbit/s` jako „100 megabitů za sekundu“.

- `10-20 km/h` se čte „10 až 20 kilometrů za hodinu“; rozsah rozpoznají i známé jednotky zapsané slovně.
- Typografická pomlčka označuje rozsah i bez známé jednotky. Nejednoznačné samotné `5-10` se nemění.
- Číselné výpočty podporují `+`, `-`, `−`, `*`, `×`, `/`, `÷` a znaky rovnosti či nerovnosti.
  `5-5=0` se čte „5 mínus 5 rovná se 0“; výslovný kontext výpočtu má přednost před rozsahem.
  Odčítání rozpoznají i slovní nápovědy výsledku jako „je“/„rovná“. Výsledky se pouze čtou, nepočítají ani neopravují.
- `≥10`/`>=10` se čte „více nebo rovno 10“; čtou se také `≤`, `<=`, `<`, `>`, `≠`, `!=`, `≈` a `±`.

Jde o konzervativní pravidla zápisu, nikoli obecný algebraický parser. Číselná data a identifikátory se zachovávají;
libovolné jednotky, závorkované výrazy jednotek a nejednoznačný slovní kontext mohou vyžadovat doplnění katalogu či pravidel.
Prohlížeč zachovává číselné operátory a před odesláním do TTS nedělí číselné rozsahy na jejich pomlčce.
V českém XTTS zůstávají tečky za výsledky vyslovených rovnic a konci rozsahů větnou interpunkcí, nikoli řadovou příponou.
České rozsahy řadových číslovek využívají také kontext: `10.–11. hodiny` se čte „desáté až jedenácté hodiny“ a
`**21.–22. listopadu**` jako „dvacátého prvního až dvacátého druhého listopadu“. Oba enginy sdílejí tuto
přípravu. Tvary hodin, datumů, následující podstatná jména a oddělovače rozsahů jsou v `data/tts-numbers.cs.json`;
prohlížeč zachovává rozsahy řadových číslovek pohromadě i při postupném přijímání textu.

**Hack pro koncovou tečku v XTTS:** tečka na konci věty může vyvolat nepříjemný zvuk navíc,
například slabiku „čé“ nebo „ké“. Projev závisí na větě a je zvlášť rušivý u krátkých průpovídek;
při poslechovém ověření odstranění koncové tečky tento zvuk potlačilo a hlas zůstal přirozený.
Proto XTTS odstraňuje koncové tečky (včetně výpustek před uzavíracími uvozovkami či závorkami) těsně před tokenizací,
až po rozdělení vět v aplikaci i v XTTS. Jde o obcházení chyby modelu, nikoli o opravu její příčiny.
Tečky neodstraňovat dříve: jsou potřebné pro správné rozdělení textu na úseky.
Stejná příprava platí pro celé WAV, streamování zvuku i samostatný poslechový test;
zobrazený/uložený text, vnitřní interpunkce, otazníky/vykřičníky ani vstup Piperu se nemění.

Český vstup XTTS před tokenizérem Coqui normalizuje číselná data, rozsahy dat a řadové číslovky,
které přibalená česká implementace num2words neumí převést. Upravitelné názvy měsíců a tvary číslovek
jsou v `data/tts-numbers.cs.json`; známá data používají druhý pád dne, ostatní známé řadové číslovky základní tvary
a vyšší řadové číslovky se čtou jako základní číslovky. Jde o přípravu řeči, nikoli úplný český gramatický rozbor;
uložený text chatu ani vstup Piperu se nemění. Prázdné chyby závislostí nově obsahují třídu chyby nebo náhradní zprávu.

Soubor `tts-numbers.cs.json` je oprava specifická pro češtinu. Anglický vstup tento krok přeskakuje
a převod číslovek zajišťuje přímo Coqui; soubor `tts-numbers.en.json` se proto nepoužívá.

Model, vestavěné hlasy i samotná syntéza jsou místní. První instalace vyžaduje stažení z internetu. Při syntéze je vypnutý přístup k modelovému hubu
a telemetrie. Prostředí `.local/xtts-venv` nemění `.venv` pro STT a Piper. Whisper a XTTS však sdílejí VRAM;
při nedostatku paměti aplikace oznámí chybu a nepřepne tajně hlas ani výpočet do cloudu.
Všech 58 hlasů XTTS sdílí jediný model; jeho stažení a úklid řídí společná mezipaměť hlasů popsaná níže.

Katalog mluvčích je v `data/xtts-voices.json`. Výchozí běhové nastavení je v sekci `xtts` v `config.defaults.json`;
částečné uživatelské přepisy patří do nejvyšší sekce `xtts` v `.local/config.json`.
`enabled: false` skryje XTTS z nabídky dostupných hlasů, `pythonPath` a `modelDirectory` určují místní instalaci
a `requestTimeoutSeconds` omezuje jednotlivý požadavek (výchozí 300 s, rozsah 10–900 s).
`warmupOnPrepare` má výchozí hodnotu `true`; explicitní `false` zahřátí přeskočí a ponechá inicializaci prvního
výpočtu na první čtený úsek. Upravitelné zahřívací věty jsou v `data/xtts-warmup.json`.
Příprava vrací odděleně `load_seconds` a `warmup_seconds`. Metriky běžného WAV dál ukazují dobu načítání hlasu
a syntézy; přednačtení přesouvá čas inicializace dopředu, neodstraňuje ho.
Ověření GPU a HTTP 9. listopadu 2026 (RTX 3070): načítání 30,83 s, tiché zahřátí 3,66 s;
přepnutí mluvčího znovu použilo proces bez opakování zahřátí. Protokol: `test-output/xtts-app-check/20261109-132514/results.json`.
Explicitní hodnoty se nepřepisují výchozími; změnu cest použije další požadavek spuštěním nového procesu.
Při vlastních cestách udržuj `xtts.modelDirectory` shodné s umístěním staženým přes `xttsLab.modelDirectory`.
Model i jeho výstupy zůstávají pod nekomerční licencí CPML uvedenou níže.

Kontroly: `.venv\Scripts\python.exe -m unittest tests.test_xtts_backend tests.test_xtts_worker tests.test_xtts_text tests.test_speech tests.test_config_defaults -q`,
`node tests/test_speech_queue.cjs` a `node tests/test_i18n.mjs`.
Skutečný test GPU a HTTP: `.venv\Scripts\python.exe scripts/check_xtts_app.py`.
Ověří dostupné hlasy, dvě české syntézy, zachování stejného procesu při změně mluvčího a jeho ukončení po návratu na Piper;
WAV a výsledky ukládá pouze do `test-output/xtts-app-check/`. Uživatelské nastavení nemění.
Ověřeno 8. listopadu 2026 na RTX 3070: první načtení 30,5 s, přepnutí mluvčího bez opětovného načtení.

### Správa hlasových reakcí a poslechové experimenty

V **Nastavení → Hlasové projevy** lze vytvářet pojmenované reakce a nahrávat k nim několik zvukových předloh. Každá reakce má sbalovací řádek ve stejném stylu jako seznam animací. Záhlaví ukazuje název a počet nahrávek, kliknutím rozbalíš soubory a ovládání. Smazání celé reakce je dostupné ikonou koše v záhlaví a vyžaduje potvrzení v dialogu. Rozbalená zůstává nejvýše jedna reakce a její stav se zachová při aktualizaci seznamu. Název se ukládá automaticky po krátké pauze v psaní nebo při opuštění pole; přiřazení k událostem se zachová. Před výběrem souborů zvol ženskou nebo mužskou předlohu. Nahrávání začne automaticky po výběru souborů. Lze nahrát více souborů najednou: podporované jsou mono nebo stereo WAVy s 16bitovým PCM, 16–48 kHz, nejvýše 30 sekund a 12 MiB na soubor. Stereo se převede na mono beze změny hlasitosti.

Nahrávky jsou ve stále otevřeném ohraničeném panelu jako kompaktní seznam bez rozbalování, ve stejném stylu jako animace. Každý řádek má vpravo tři ikony: **Přehrát originál**, **Přehrát převod** a **Smazat nahrávku**. Převod lze přehrát až po jeho přípravě pro aktuální hlas a rychlost. Smazání odstraní originál i jeho převody pro všechny hlasy; další nahrávku přidej společným uploadem. Není zde vypínání souborů, samostatná výměna ani vyřazování převodů podle hlasu. **Smazat reakci** odstraní celou skupinu se soubory; existující odkaz události zůstane neobsazený, dokud se nezmění přiřazení.

Předlohy se vybírají podle nastavení **Jak o sobě má mluvit?**: ženské nebo mužské. Neexistuje další volba pohlaví podle hlasu TTS. V **Reakcích na události** vyber vlastní skupinu v poli **Uložený hlasový projev**, včetně skupin bez nahrávek. Při spuštění se náhodně vybere její odpovídající soubor, pokud možno jiný než naposledy. Použije se aktuální převod pro zvolený hlas; chybějící, neaktuální nebo poškozený převod nahradí příslušný originál. Bez odpovídajícího originálu se zvuk přeskočí a text i animace pokračují. Při události se nikdy negeneruje audio.

Při změně hlasu, rychlosti, pohlaví nebo knihovny se doplní pouze chybějící převody. **Připravit chybějící zvuky** přípravu spustí i při vypnuté automatice. Rozhraní ukazuje fázi a počet souborů; přípravu lze zrušit nebo opakovat. Probíhá jedna úloha, starší požadavky se ruší. Smazaný zdroj ani změněný katalog či nastavení převodníku nesmí dokončená úloha znovu zveřejnit jako aktuální. Převody se ukládají podle ID a obsahu předlohy, hlasu, rychlosti a nastavení generátoru. Přejmenování skupiny je nezneplatní.

Generátor vyžaduje instalaci přes `setup_cosyvoice.cmd`. Příprava používá jedno logické jádro, nízkou prioritu, dostupnou GPU a hlídání rezervy 3 GB RAM; reference sdílí běžný TTS proces Miky. Generování může trvat několik minut. Bez generátoru zůstávají originály přehratelné. Aktuální úprava zachovává špičky před následným srovnáním RMS s předlohou; nezaručuje odstranění praskání ani poslechovou kvalitu. Přehrávání používá společnou hlasovou frontu, hlasitost hlasových reakcí a vybraný zvukový výstup. Zastaví je zastavení hlasu, celé reakce i zahájení nahrávání.

Katalog, originály a odvozené soubory jsou v `.local/vocal-reaction-library/`, umístění nastavuje `vocalReactions.libraryDirectory`; prázdná hodnota knihovnu vypne. Výchozí skupiny, referenční texty a zpracování určuje `data/vocal-reaction-library.defaults.json` přes `libraryDefaultsFile`. Sdílené volby z `config.defaults.json` lze přepsat v `.local/config.json`, včetně `automatic`, `selectionDelayMs` a `timeoutSeconds`. Zdrojem zvuků jsou nahrané soubory a případné explicitní položky ve `web/assets/sounds/catalog.json`, včetně jejich hlasových převodů. Přibalený katalog je nyní prázdný. Knihovna začíná prázdná, bez systémových zvuků a předdefinovaných skupin reakcí. Neexistuje záloha z přibalených šablon, experimentálních klipů ani starých balíčků; i při chybějícím indexu knihovna začne prázdná. Vlastní nahrávky vlož po poslechové kontrole přes knihovnu. Explicitně prázdný katalog zůstává prázdný.

Ověření správy knihovny z 15. listopadu 2026: prošlo 54 cílených Python testů hlasových reakcí a všech 89 JavaScriptových testovacích souborů. Skutečný převod Narelle vytvořil jeden klip o délce 1,38 s (66 284 bajtů); další požadavek použil mezipaměť bez dalšího generování. Výsledek je v `test-output/vocal-library-smoke/result.json`, logy v `logs/vocal-library-*.log`. Celkový Pythonový běh nebyl zelený: testy připojení ChatGPT a Home Assistantu narazily na 12 chyb Windows DPAPI; nejde o potvrzení úspěchu celé sady. Samotné automatické kontroly nepotvrzují poslechovou kvalitu.

#### Hlasové vyplnění čekání a limity nahrávání

V **Nastavení → Hlasové projevy → Hlasové reakce při rozhovoru** zapni
**Hlasově vyplňovat čekání na odpověď**, nastav **Prodlevu při čekání (sekundy)**
a zaškrtni jednu nebo více položek ve **Skupinách pro čekání**. Výchozí prodleva je 2,5 s; povolený rozsah je 0,5–3600 s.
Funkce je výchozně vypnutá a vyžaduje zapnuté automatické čtení odpovědí a vybraný hlas.
Skupiny a nahrávky spravuješ ve stejné sekci uložených projevů. Nabídky používají názvy
skupin v jazyce rozhraní; systémové skupiny jsou před uživatelskými, obě části abecedně.
Bez zaškrtnutých skupin zůstane ticho; prázdný výběr se zachová i po načtení knihovny.

Během počátečního čekání na hlas odpovědi se pro každý projev nejdříve náhodně vybere
jedna ze zaškrtnutých skupin a potom náhodná existující nahrávka z ní. Skupiny mají stejnou
šanci bez ohledu na počet jejich nahrávek; po každém dokončeném projevu začne prodleva znovu. Stejná nahrávka
se může opakovat v jedné pauze i mezi odpověďmi. Používá se stávající hlasový přehrávač,
aktuální hlas a připravené převody, hlasitost hlasových reakcí a současný zvukový výstup.
Chybějící zvuk se přeskočí; samotná výplň nevyvolává generování nového audia ani požadavek
na LLM. Pro čekání se hodí krátké neutrální projevy typu „hmm…“; obsah nahrávek vybíráš sám.

Výplň skončí při připravení prvního zvuku odpovědi, nikoli při prvním neúplném tokenu.
Odpověď má přednost i během projevu; platí to pro postupné i celé předčítání.
Nová otázka, zahájení řeči uživatele či ručního nahrávání, zastavení hlasu, zrušení nebo
chyba požadavku výplň zruší. Projev se nezapisuje do chatu ani historie.
Volby `waitingVocalDelay`, `waitingVocalEnabled` a `waitingVocalGroup` se ukládají
do `.local/config.json` s distribučními výchozími hodnotami v `config.defaults.json`.
Vlastní přiřazení i explicitně prázdné hodnoty se zachovávají.
Položky `waitingVocalGroup` a `monologueVocalGroup` jsou seznamy identifikátorů skupin.
Původní jedna skupina se při načtení převede na seznam s jednou položkou a původní
prázdná hodnota na prázdný seznam. Každý režim má vlastní nezávislý výběr; nedostupné
přiřazené skupiny zůstanou označené a lze je odškrtnout.

Události **Nahrávání - blížící se limit** a **Nahrávání - dosažen časový limit** mají
samostatná přiřazení v editoru reakcí. První nastane jednou při 45 s, kdy začíná varování
mikrofonu, druhá jednou při skutečném dosažení limitu 55 s. Pokračování téže promluvy
varování neopakuje; krátká nahrávka ani ruční zastavení událost limitu nevyvolají.
Limit automaticky neodesílá neúplnou otázku. Nové události nemění vlastní přiřazení
a explicitně prázdná knihovna událostí zůstane prázdná. Lze přiřadit animaci,
text nebo uložený projev. Přehrávání hlasových částí při průběžném naslouchání
řídí níže popsaná volba **Zvuk při nahrávání**; animace fungují v obou režimech.

Pro současné přehrávání a průběžné nahrávání nastav ve stejné části **Zvuk při nahrávání**.
Volbu měň podle skutečně používaného výstupu; není odvozovaná z názvu zařízení.
Tentýž zvukový výstup může vést do sluchátek i reproduktoru, takže název ani samotné zapnutí
potlačení ozvěny v prohlížeči nepotvrzují ochranu přepisu.

- **Reproduktor / neznámý výstup — přeskočit zvuky během záznamu:** výchozí režim. Posluchačské zvuky a hlasové varování se během záznamu přeskočí, aby se hlas Miky nedostal do STT. Nahrávání se kvůli nim nepřerušuje. Animace událostí zůstávají použitelné; výplň čekání po odeslání otázky funguje dál.
- **Sluchátka — zvuk se nepřenáší do mikrofonu:** umožní posluchačské zvuky i hlasové části událostí limitu při pokračujícím nahrávání. Zvol pouze při skutečném použití sluchátek bez přeslechu do mikrofonu a před návratem k reproduktoru přepni zpět. Volba je tvé určení zapojení, nikoli výsledek automatického měření ozvěny. Přepnutí zastaví právě přehrávanou reakci při záznamu.

Pro posluchačské reakce zapni **Posluchačské reakce při monologu**, nastav
**Prodlevu posluchačské reakce (sekundy)** (výchozí 15 s, rozsah 0,5–3600 s)
a zaškrtni jednu nebo více položek ve **Skupinách posluchačských reakcí**. Funkce je nezávislá na automatickém čtení
odpovědí i výplni čekání a výchozně je vypnutá. Nahrávka se náhodně vybere po nastavené
době záznamu: nejdříve se losuje jedna ze zaškrtnutých skupin a pak nahrávka z ní.
Po dohrání se prodleva odměřuje znovu. Opakování stejné nahrávky je povolené.
Reakce nepřerušuje nahrávku, nemaže PCM, neresetuje její limit a nezpůsobí odeslání otázky.
Při pauze, přepisu nebo jiné řeči se projev nespouští; pokračování téže promluvy nezakládá
novou nahrávku. Po skončení či zastavení se zruší i rozpracované načítání projevu.
Tlačítko zastavení hlasu potlačí další přitakání do konce aktuální nahrávky.

Varování po 45 s přeruší běžné přitakání a má přednost; v posledních 10 sekundách
už běžné posluchačské reakce nepokračují. Hlasové části varování včetně případného TTS
textu respektují stejný režim výstupu jako uložené zvuky. Nahrávání kvůli nim zůstává
souvislé i při vypnutém obecném naslouchání během odpovědi; toto obecné nastavení
pro ostatní řeč se nemění. Po skutečném dosažení 55 s následuje druhá samostatná událost.

Volby `monologueVocalDelay`, `monologueVocalEnabled`, `monologueVocalGroup`
a `recordingPlaybackMode` se ukládají do `.local/config.json` s distribučními výchozími
hodnotami v `config.defaults.json`. Obsah skupin zůstává ve stávající knihovně hlasových
projevů; při monologu se kvůli přitakání nevolá LLM ani negeneruje nové audio.

Automatické testy pokrývají načtení a překlady skupin, opakovaný náhodný výběr při čekání
i monologu, přednost hlasu odpovědi a varování, rušení časovačů a opožděného načítání,
zachování stavu nahrávače i zaznamenané doby během projevu, přepnutí na reproduktor,
události limitu a HTTP dostupnost skriptů potřebných ke startu. Nejde o potvrzení
akustické izolace konkrétních sluchátek ani o poslechové hodnocení hlasů.

#### Samostatné poslechové experimenty a diagnostika

Samostatné poslechové pokusy a jejich hodnocení jsou v `test-output/vocal-reactions/` a `data/vocal-reaction-evaluations.json`. Smích Narelle se silnější lokální opravou a opravené „aaah“ byly poslechově přijaté; u Jirkova problémového smíchu je náhrada B pouze předběžně lepší. Ruční úprava jednoho zvuku není obecnou opravou celé knihovny. Dech byl z dalšího experimentování vyřazen.

`setup_cosyvoice.cmd` připraví oddělený Python 3.11 a CosyVoice 2 v `.local/cosyvoice/`
a model v `models/cosyvoice2-0.5b/`. Hlavní prostředí Miky se nemění. Vybrané váhy potřebují
přibližně 4,1 GB; další místo zabere Python, PyTorch, závislosti a instalační mezipaměť.
Zdrojový kód i váhy mají připnuté revize. CosyVoice používá licenci
[Apache 2.0](https://github.com/QwenAudio/CosyVoice/blob/main/LICENSE); pro referenci platí i podmínky hlasu TTS.

Pro porovnávání a reprodukci pokusů jsou k dispozici následující pomocné skripty. Obsah vybírají datové specifikace; některé vyžadují stažené originály a výstupy předchozích kol, které nejsou součástí čisté instalace.

| Nástroj | Použití |
| --- | --- |
| `scripts/downloaded_vocal_reaction_lab.py` | Převod stažených předloh do více hlasů; `--spec` vybírá datový experiment, `--directory` nový výstupní adresář. |
| `scripts/repair_vocal_transients.py` | Lokální zeslabení nebo náhrada vybraného úseku podle `--spec`, včetně celých WAVů a krátkých srovnávacích výřezů. Jde o ruční pokusy, ne automatickou opravu aplikace. |
| `scripts/vocal_reaction_variants.py` | Časové obměny existujícího zvuku podle datové specifikace; vyžaduje FFmpeg. |

Porovnání stažených předloh používá nejvýše polovinu dostupných logických jader; na ověřeném počítači tři ze šesti. Aplikační příprava, původní generovací experiment a lokální opravy zůstávají na jednom jádru. Referenční řeč a náročné modely nespouštěj zbytečně znovu, pokud lze použít uloženou referenci. Logy přípravy aplikace jsou v `logs/vocal-prepare-*.log` a pracovní reference se po úspěšném dokončení odstraní.

`vocal_reactions.cmd` načte uložený hlas a rychlost, vytvoří jimi krátkou referenci a ukončí svůj
proces XTTS před generováním reakcí. Referenci, devět pokusů se smíchem/dechem a poslechovou
stránku `index.html` ukládá do nové složky `test-output/vocal-reactions/`, diagnostiku do `logs/`.
Volba `--voice xtts:cs:narelle-moon` vybere nainstalovaný hlas bez změny nastavení aplikace.
Prázdný hlas se nenahrazuje jiným a chybějící hlas se automaticky nestahuje.

Původní generovací experiment má od startu nízkou prioritu, afinitu na jediné logické jádro
a jedno výpočetní vlákno; omezení afinity dědí i podřízené procesy. Na tomto šestivláknovém
CPU to omezuje tyto procesy přibližně na šestinu celkového CPU. Dohled každé dvě sekundy
kontroluje dostupnou RAM a při poklesu pod 3 GB běh ukončí; nejde o pevný limit přidělené paměti.
Spotřeba disku a GPU omezena není. Přerušení a časový limit hlavního skriptu ukončí jeho strom
procesů ve Windows. Další náročný běh je potřeba předem oznámit.
`vocal_reactions.cmd --resume --directory test-output/vocal-reactions/first-narelle` pokračuje
s existující referencí a přeskočí úspěšné klipy; kontroluje přitom kontrolní součet reference.
Při načítání se vynechávají nepotřebné trénovací objekty z konfigurace CosyVoice.

Pro další poslechové kolo slouží `vocal_reactions.cmd --experiment data/vocal-reaction-pair-followup.json`.
Soubor experimentu vybírá typy projevů, seedy, existující hlasovou referenci a srovnávací klipy.
Zvolený hlas i rychlost musí odpovídat referenci; kontroluje se i její kontrolní součet.
Na nové stránce jsou vybrané původní klipy vedle nových kandidátů. Nastavení experimentu se
uloží do zprávy pro pozdější `--resume`; uložené nastavení aplikace se nepřepisuje.

Lehké časové obměny vybraného klipu bez načítání modelu připraví
`python scripts/vocal_reaction_variants.py --experiment data/vocal-reaction-tempo-variants.json --directory test-output/vocal-reactions/tempo-narelle`.
Výstupní složka musí být prázdná. Vstupní klip a tempa jsou v datovém JSON; FFmpeg musí být v `PATH`.
Filtr `atempo` mění tempo bez zamýšlené změny výšky hlasu, ale přirozenost výsledku je třeba poslechnout.
Jde o odvozené varianty stejného projevu. Také tento skript používá nízkou prioritu, jediné jádro a dohled nad RAM.

Výchozí generování běží na CPU. Jednotlivé volby `vocalReactionLab` v `config.defaults.json`
lze přepsat ve stejnojmenné sekci `.local/config.json`, například `device` na `cuda`, pokud
je dost volné VRAM. Vstupy a lokalizované reference jsou v `data/vocal-reaction-samples.json`;
prázdné seznamy se nedoplňují. CosyVoice při syntéze vypíná přístup k Hugging Face.

Samostatné značky `[laughter]` a `[breath]` jsou experiment: podobnost hlasu, přirozenost
a případná nechtěná slova musí posoudit posluchač. Dech není zaručený povzdech, melodické
pobrukování zatím není zahrnuto. Zpráva JSON obsahuje časy, velikosti a chyby jednotlivých
pokusů. Výstupy samostatných experimentů se automaticky neimportují do aplikační knihovny; použitelné nahrávky přidej uploadem po poslechové kontrole.

### Samostatný poslechový test XTTS-v2 na NVIDIA GPU

Piper zůstává dostupný vedle volitelného XTTS. Samostatný poslechový test běží v `.local/xtts-venv`,
nemění hlavní `.venv`, STT ani nastavení hlasu rozhovoru. Slouží k porovnání hlasů mimo rozhovor.

1. Jednou spusť `setup_xtts.cmd`. Stáhne CUDA PyTorch 2.8, Coqui TTS 0.28 a model XTTS-v2
   do `models/xtts-v2`. Počítej s několika GB stahování a volného místa; internet je potřeba pro instalaci.
2. Spusť `test_xtts.cmd`. Na GPU vytvoří stejné české ukázky hlasy Ana Florence, Claribel Dervla
   a Barbora MacLean a přidá srovnání s nainstalovanou Kasandrou z Piperu na CPU.
3. Otevře místní stránku s přehrávači. Každý běh má vlastní adresář `test-output/xtts/<čas>/`
   s `index.html`, WAV soubory a `results.json`; poslední úspěšný běh odkazuje `test-output/xtts/latest.html`.

Samotná syntéza běží offline, bez uploadu textů a nahrávek, cloudového API nebo plateb za promluvy.
Časy zahrnují hotový WAV, první vygenerovaný streamovaný blok a RTF (pod 1 znamená rychlejší než reálný čas).
První blok není změřené zpoždění slyšitelného přehrávání. Načtení modelu, zahřívací průchod a špička
paměti přidělené/rezervované PyTorchem se uvádějí odděleně. Test neověřuje souběžný výpočet STT a TTS;
RTX 3070 sdílí VRAM s Whisperem, avatarem a dalšími aplikacemi. Při nedostatku paměti uvolni GPU a test zopakuj.
Barvu hlasu, přízvuk a správnost výslovnosti musí posoudit posluchač; lepší výsledek než Piper není zaručený.

Ověřeno 8. listopadu 2026 na RTX 3070: vzniklo 9 WAV ukázek XTTS a 3 srovnávací WAV Piperu.
Po zahřátí vznikl první blok XTTS za 1,00–1,41 s; RTF streamovaného režimu byl 1,14–1,27,
tedy zatím mírně pomalejší než reálný čas. Načtení modelu trvalo 30,4 s, zahřívací průchod 13,9 s
a špička rezervované paměti PyTorchem byla 2634 MiB. To není celková obsazenost GPU ostatními aplikacemi.
Plynulý rozhovor a souběh s Whisperem vyžadují samostatné ověření před integrací.

Další volby:

```bat
test_xtts.cmd --speaker "Ana Florence"
test_xtts.cmd --list-speakers
test_xtts.cmd --reference "D:\Audio\reference.wav"
```

Vlastní čistá hlasová nahrávka nahrazuje vestavěné hlasy; použij nahrávku, kterou máš právo použít.
Upravitelné české texty jsou v `data/tts-listening-samples.cs.json`, anglické v `data/tts-listening-samples.en.json`;
přidání nebo odebrání ukázky nevyžaduje změnu kódu. Výchozí sada je česká. Pro anglický poslech nastav
`xttsLab.samplesFile` na `data/tts-listening-samples.en.json` a `piperVoices` na anglické hlasy nebo `[]`.
Jazyk XTTS určuje položka `language` v souboru ukázek. Starý název `data/tts-listening-samples.json`
v uživatelské konfiguraci zůstává podporovaný: pokud soubor existuje, použije se jeho obsah, jinak česká sada.
Výchozí parametry jsou v sekci `xttsLab` v `config.defaults.json`. Uživatelské přepisy patří do stejnojmenné
sekce na nejvyšší úrovni existujícího `.local/config.json` (vedle `values`, nikoli dovnitř).
Test konfiguraci nezapisuje a respektuje i explicitní prázdné seznamy: `piperVoices: []` vypne Piper,
`speakers: []` vyžaduje výběr přes `--speaker` nebo vlastní nahrávku. Například částečný přepis
`"xttsLab": {"speakers": ["Ana Florence"], "streaming": false}` porovná jen tento hlas v režimu celého WAV.
`--no-piper` přeskočí Piper jednorázově. Změnou `samplesFile` lze použít jiný datový soubor.

Model i jeho výstupy podléhají [Coqui Public Model License](https://huggingface.co/coqui/XTTS-v2/blob/main/LICENSE.txt),
která dovoluje nekomerční použití včetně osobního testování. Není to licence pro komerční nasazení.
Zdroje: [XTTS-v2](https://huggingface.co/coqui/XTTS-v2),
[dokumentace XTTS](https://coqui-tts.readthedocs.io/en/latest/models/xtts.html),
[udržovaný Coqui TTS](https://github.com/idiap/coqui-ai-TTS).

Kontroly bez stahování modelu: `.venv\Scripts\python.exe -m unittest tests.test_xtts_lab tests.test_config_defaults -q`.

### Jeden výběr hlasu, automatické stažení a mezipaměť

V **Nastavení → Hlas odpovědi** vyber požadovaný hlas. Jediná nabídka obsahuje připravené i nestažené
hlasy pro jazyk komunikace, označené **Připravený** nebo **Stáhnout model · velikost**. Druhý výběr modelu,
**Použít hlas**, ruční stahování a obnovování katalogu už v rozhraní nejsou.
Přibalený katalog obsahuje 38 anglických a 3 české varianty Piperu a 58 mluvčích XTTS pro oba jazyky.
Informace o vybraném modelu a podmínky použití jsou dostupné odkazem pod výběrem.
Výslovně prázdná uložená volba zůstává prázdná. Pokud není zvolený konkrétní hlas ani připravený náhradní model,
zobrazí se **Vyber hlas…** a samotné otevření nabídky nic nestahuje.

Samotná volba chybějícího hlasu zahájí stahování na pozadí. Pod nabídkou se zobrazí průběh; po dokončení
se zpřístupní **Poslechnout ukázku** a model se tiše načte. Opuštění stránky, zastavení přehrávání ani výběr
jiného hlasu serverové stahování nezruší. Stažené modely zůstávají na disku, takže návrat k nim funguje offline.
Současné požadavky sdílejí stejný přenos, včetně různých hlasů XTTS. Čekající řeč lze zastavit bez pozdějšího
spuštění jejího zvuku. Při chybě zůstane vybraný hlas zachovaný a lze použít **Zkusit přípravu hlasu znovu**.

První výběr XTTS případně připraví také oddělené prostředí `.local/xtts-venv`; hlavní prostředí STT a Piperu
se nemění. XTTS model má přibližně 1,87 GB; při první instalaci jeho prostředí se navíc stahuje několik GB
knihoven CUDA/PyTorch. Všech 58 hlasů sdílí stejný model, takže přepnutí mluvčího nic dalšího nestahuje.
`setup_xtts.cmd` zůstává volitelnou možností předinstalace. Po instalaci probíhá syntéza plně lokálně.

Přímo v nastavení hlasu lze tlačítkem **Odstranit nepoužívané hlasové modely** výslovně uvolnit disk.
Úklid zachová aktuální volbu, právě načtený hlas i hlasy uložené v jazykových profilech. Pokud je mezi nimi kterýkoli hlas XTTS,
zachová celý sdílený model. Neprobíhá během stahování ani syntézy, nemaže hlasové prostředí, uživatelské nahrávky
ani ostatní soubory a nemění uložené volby. Modely se při běžném přepnutí hlasu nikdy automaticky nemažou.
Automatický úklid XTTS je omezen na modelové složky uvnitř projektového `models/`.

Piper ověřuje velikosti a kontrolní součty MD5 proti katalogu; XTTS ověřuje velikosti a SHA-256 podle
`data/xtts-model.json`. Částečné přenosy se nezpřístupní jako připravený model a chybný přenos lze zopakovat.
Modely jsou v `models/piper/` a `models/xtts-v2/`, mimo Git a zálohy rozhovorů. Běžné procházení katalogu
ani používání připraveného hlasu nevyžaduje internet. Nevzniká předplatné, spotřeba API kreditů ani trvalá audiohistorie.
Piper modely s více mluvčími zatím používají výchozího mluvčího. Zdroj katalogu:
[Piper voices](https://huggingface.co/rhasspy/piper-voices/blob/main/voices.json).

Ověření: `.venv\Scripts\python.exe -m unittest tests.test_voice_cache tests.test_voice_library tests.test_xtts_backend -q`,
`node tests/test_voice_library.cjs`, `node tests/test_voice_selection.cjs`, `node tests/test_speech_queue.cjs`.

### Průběžné čtení při generování textu

V nastavení hlasu odpovědi zapni automatické čtení a ponech zaškrtnuté **Začít číst průběžně po větách, ještě před dokončením odpovědi**.
První dokončený hlasový úsek se předá vybranému místnímu hlasovému modulu bez čekání na celou odpověď LLM.
Při jeho přehrávání se připravují další úseky, nejvýše dva hotové zvukové úseky dopředu.
TTS běží vždy jen jednou a zvuk se přehrává v pořadí bez souběhu jednotlivých úseků.
Rozpracovaná koncová věta bez tečky se dočte po dokončení odpovědi.
Při zapnutém **Rozdělovat souvětí po částech** se úseky dělí také na čárkách, dvojtečkách, střednících a pomlčkách.
Konce vět a výpustky (`..`, `...`, `…`) zůstávají hranicemi při obou nastaveních.
Text v uvozovkách a závorkách se odděluje od okolí, včetně vnořených pasáží;
apostrofy uvnitř slov, desetinná čísla, časy, číselné rozsahy a spojovníky uvnitř slov hranici nevytvářejí.
`speechClauseMinChars` (výchozí 24) brání drobným úsekům na čárkách, dvojtečkách, střednících a pomlčkách;
v **Nastavení → Konverzace, ukládání a výkon** lze nastavit 0 pro dělení i krátkých částí. Uvozovky, závorky a konce vět
na tomto limitu nezávisí. Každý úsek zachovává interpunkci i nastavené ticho `speechLeadInMs`
(výchozí 125 ms), které tvoří také pauzu mezi úseky. To může zkrátit čekání na první slova,
zvlášť u XTTS; větší počet krátkých požadavků na syntézu však může prodloužit celkové generování.
Velmi dlouhé úseky se dál dělí na hranici slov podle `speechChunkChars`. Dělení zohledňuje běžné
české i anglické zkratky a Markdown kód či odkazy; není to úplný jazykový parser.
Ruční čtení uložených odpovědí i **Přečíst poslední odpověď** používá stejné hranice úseků a frontu přehrávání,
i když je automatické čtení nebo čtení během generování textu vypnuté. Starší zprávy nepotřebují převod;
jejich text se rozdělí při každém spuštění přehrávání. Ukázky hlasů zůstávají jedním textovým úsekem a také mohou používat streamování zvuku XTTS.

Zastavení hlasu, nová otázka nebo hlasové přerušení zahodí zbytek fronty i později vrácené výsledky staré syntézy.
Stejná odpověď se po dokončení textu nepřečte znovu celá. Při chybě nebo zrušení LLM se zbývající hlasová fronta zastaví;
již přehrané věty pochopitelně mohly být součástí odpovědi, která se nakonec nedokončila.
Checkbox pro headset platí i během přehrávání této fronty.

Pokud prohlížeč zablokuje automatické přehrání, klikni jednou na ▶; po dohrání úseku se pokračuje dalšími.
**Uložit tento úsek jako WAV** uloží právě vybraný úsek i při ručním čtení uložených odpovědí;
nespojuje celou odpověď do jedné nahrávky.
Ověření dělení a fronty: `node tests/test_speech_chunks.cjs` a `node tests/test_speech_queue.cjs`.

Hlasy a licence:

- Kasandra: [ondrazarici / Cassandra-Kasandra-piper-cz](https://huggingface.co/ondrazarici/Cassandra-Kasandra-piper-cz), autor Ondřej Šimek, CC BY 4.0 dle modelové karty.
- Jirka: [OHF-Voice voice datasets](https://github.com/OHF-Voice/voice-datasets), CC0 dle modelové karty.
- Modelové karty jsou uloženy v `models/piper/*.MODEL_CARD`.
- Piper runtime: [OHF-Voice/piper1-gpl](https://github.com/OHF-Voice/piper1-gpl), GPL-3.0.

## Krátké spontánní průpovídky

Jediný přepínač **Přehrávat průpovídky automaticky v klidu** ovládá automatiku a je ve výchozím
stavu vypnutý. Volba se ukládá do `.local/config.json` jako `remarksAutomatic`; výchozí hodnota je v
`config.defaults.json`. Vypnutí zruší právě připravovanou nebo přehrávanou automatickou hlášku.
Ruční náhled žádný povolovací checkbox nepotřebuje a funguje i při vypnuté automatice.

**Nastavení → Spontánní průpovídky** obsahuje knihovnu 18 českých/anglických průpovídek pro ruční náhled:
spokojené, hravé, zamyšlené a drobné hlasové projevy. Vyfiltruj náladu, vyber hlášku nebo použij
**Vybrat jinou průpovídku** a potom **Vyzkoušet průpovídku**. Text odpovídá jazyku komunikace nezávisle
na jazyku rozhraní. Přehrání používá aktuální hlas odpovědi a rychlost, mimiku a volitelná gesta;
volba gest se ukládá na serveru. Je potřeba nainstalovaný hlas. Pobrukování přes TTS je pokusné,
nejde o připravenou hudební nahrávku.

Náhled je dostupný v klidu: nejprve ukonči aktivní hlasový rozhovor. Generování odpovědi, nahrávání/přepis
mikrofonu, probíhající řeč, analýza hudby/tanec a animace avatara mají přednost.
**Zastavit průpovídku**, **Vše zastavit**, nový rozhovor/činnost nebo změna jazyka komunikace náhled zruší,
včetně rozpracované syntézy. Rozpoznávání řeči se pozastaví i při souběžném naslouchání a obnoví se
po krátké ochraně před dozvukem reproduktoru. Průpovídka neaktivuje rozhovor ani nevyžaduje odpověď.

Nevolá se LLM, průpovídka se nezapisuje do historie chatu a vygenerované audio je jen dočasně v paměti;
po dokončení/zrušení se uvolní.
Výchozí hlášky vyjadřují stylizovanou náladu postavy, nikoli zjištěný stav okolí; nevyžadují údaje
o počasí ani znalost uživatelovy činnosti.

**Automatické průpovídky** používají výše popsaný přepínač **Přehrávat průpovídky automaticky v klidu**, ve výchozím stavu vypnutý. Výchozí náhodný
rozestup je 8–15 minut vhodného klidu (nastavitelné 1–86400 sekund), opakování stejné hlášky nejdříve
za 120 minut (nastavitelné 1–604800 sekund). Je-li dostupná jiná vhodná hláška, neopakuje se poslední.
Předchozí použití se zaznamenává i při ručním náhledu; v místním úložišti prohlížeče jsou pouze ID a časy,
nikoli audio. Výběr automatiky zahrnuje celou knihovnu; filtr nálady omezuje pouze ruční seznam.

Automatika vyžaduje zapnutého avatara, bez aktivního hlasového rozhovoru, přepisu, odpovědi nebo hudby.
Ruční animace mají přednost; běžné náhodné animace v klidu mohou průpovídce ustoupit.
Přepnutí aplikace či záložky, klikání, psaní, rozepsaná otázka ani otevřený dialog neresetují rozestup
a nezastavují přehrávání. Přehrávání na pozadí nevyžaduje viditelného avatara. Po omezení časovačů
prohlížečem nebo uspání počítače se přehraje nejvýše jedna splatná hláška; zmeškané se neřadí do fronty.
Vhodnost chvíle se znovu ověřuje před přehráním připraveného audia. Prohlížeč může před prvním automatickým přehráním vyžadovat ruční náhled.

**Klidové hodiny** jsou výchozí 22:00–08:00 v místním čase prohlížeče; přes půlnoc fungují také,
stejný začátek a konec znamená celý den. Omezují automatiku, ruční náhled zůstává dostupný.
Pro vypnutí automatických průpovídek použij **Přehrávat průpovídky automaticky v klidu**.
**Vše zastavit** zruší právě připravovanou či přehrávanou hlášku a zahájí nový běžný rozestup;
nezavádí časovanou pauzu. Samostatné nerušení, časované pozastavení ani povely pozastavení/obnovení
nejsou součástí průpovídek. Jde o záměr uživatele, nikoli chybějící funkci. Staré uložené hodnoty
těchto voleb i původního hlavního přepínače se při načtení konfigurace odstraní.
Kontextové zahajování rozhovoru, vymýšlení nových průpovídek přes LLM a skutečné zvukové nahrávky
pobrukování zatím nejsou implementované.

Knihovna je v konfiguraci, nikoli v aplikačním kódu. Výchozích 18 položek je v
`config.defaults.json` pod `settings.remarkLibrary`. Vlastní seznam patří do `.local/config.json`
pod `values.remarkLibrary`; není-li uvedený, použijí se výchozí položky. Vlastní seznam nahrazuje celý
výchozí seznam, neslučuje se podle ID. Hodnota `[]` znamená záměrně prázdnou knihovnu.
Nové distribuční položky nepřepisují vlastní knihovnu. Přímo v nastavení rozbal **Přidat nebo upravit průpovídku**,
vyplň text v aktuálním jazyce komunikace, náladu, výraz a volitelné gesto a stiskni **Přidat průpovídku**. Druhý jazyk může zůstat prázdný; připravíš ho tlačítkem v bloku Jazyky.
Nová položka se uloží a vybere k náhledu. Pro odstranění vyber hlášku v seznamu a použij
**Odebrat vybranou průpovídku**. Ukládání je okamžité, při chybě se seznam nezmění a rozepsané texty zůstanou.
Pro změnu existující položky použij **Upravit vybranou průpovídku**, uprav údaje a stiskni
**Uložit změny průpovídky**; její ID se zachová. **Zrušit úpravy** vrátí formulář do režimu přidávání.
Úprava knihovny funguje i při vypnuté automatice; přidání ani úprava samy nespouští řeč.
Po první změně se uloží vlastní celý seznam včetně ponechaných výchozích položek; lze odebrat i poslední hlášku.

Před ruční úpravou zastav server, aby pozdější uložení nastavení nepřepsalo změny v souboru.
Zkopíruj výchozí seznam do existujícího objektu `values` v `.local/config.json` a tam položky přidávej,
upravuj nebo maž. Ostatní hodnoty a metadata konfigurace zachovej. Následující ukázka zobrazuje pouze
obsah určený do objektu `values`, nikoli celý soubor:

```json
{
  "remarkLibrary": [
    {
      "id": "my-remark",
      "mood": "Playful",
      "emotion": "happy",
      "gesture": "amused",
      "text": {
        "cs": "Dnes mám rozpustilou náladu.",
        "en": "I am feeling mischievous today."
      }
    }
  ]
}
```

Každá položka obsahuje jedinečné `id` (1–80 malých anglických písmen, číslic, pomlček či podtržítek;
začíná písmenem nebo číslicí), `mood` (`Cheerful`, `Playful`, `Thoughtful`, `Vocal expressions`),
`emotion` (například `happy`, `relaxed`, `wink`, případně `null`), `gesture` (například `nod`, `amused`,
`curious`, `think`, případně `null`) a `text` s neprázdnými `cs` a `en` (nejvýše 1000 znaků každý).
Knihovna může mít nejvýše 500 položek. Zachovej platný JSON; konfigurace se ověřuje při načtení i ukládání.
Potom server znovu spusť a obnov stránku. Text se vybírá podle jazyka komunikace (výchozí `cs`),
nezávisle na jazyku rozhraní; automatický překlad se neprovádí.

Ověření: `node tests/test_remarks_scheduler.cjs`, `node tests/test_remarks_automatic.cjs`, `node tests/test_remarks_editor.cjs`, `node tests/test_remarks.cjs`, `node tests/test_listen_frontend.cjs` a `node tests/test_speech_queue.cjs`.

## První test (přibližně 10 minut + první stažení)

1. Klikni **Nahrát větu**, přečti nabízenou větu přirozeným hlasem, potom **Ukončit nahrávání**.
2. Poslechni si celý záznam: začátek a konec nesmí chybět, hlas nesmí chrčet nebo být příliš tichý.
3. Použij nabízený text jako očekávaný přepis. Pokud ses přeřekl/a, uprav ho na skutečně řečená slova.
4. Zvol **turbo**, **NVIDIA GPU**, nech **VAD vypnuté**, spusť přepis.
5. Přepiš tutéž nahrávku podruhé: tím získáš čas s již načteným modelem.
6. Přepni na **large-v3** a zopakuj. První použití každého modelu stáhne jeho váhy.
7. Ulož JSON s výsledky. Volitelně ulož WAV pro pozdější porovnání s Parakeet.
8. Další nahrávka: 20–30 sekund vlastní spontánní řeči, včetně kratší pauzy. Opět porovnej oba modely.

Každá nová nahrávka vymaže zobrazené výsledky předchozí nahrávky. Exportuj je předem.
RTF = čas samotného přepisu / délka audia. Načtení a první stažení jsou vykázány zvlášť.
WER je orientační slovní chybovost; ignoruje interpunkci a velikost písmen, ale číslice a slova považuje za různé tokeny.

## Co zatím neobsahuje

Textová odpověď modelu se přijímá streamovaně a lze ji lokálně přečíst. Hlasový režim ukončuje úseky podle pauz, ne podle gramatické úplnosti vět. Avatar už je připojený; dlouhodobá automatická paměť a import běžných chatů z ChatGPT zatím zbývají.
Faster-whisper je implementace Whisperu; sama výměna implementace nezaručuje přesnější přepis.
Parakeet přidáme jako další rozpoznávač, pokud bude třeba; tento prototyp jej zatím neobsahuje.

## Soukromí a nastavení

Vybraný poskytovatel dostává text otázky a dostupný kontext podle nastavení. Kontext může
obsahovat historii, souhrn, vzpomínky, profil, přílohy a data zapnutých nástrojů. ChatGPT tato
data zpracovává u OpenAI, místní modely Ollamy na počítači a cloudové modely ve službě Ollama Cloud.

Mikrofon: Web Audio AudioWorklet → mono PCM WAV 16 kHz. Nahrávka žije v paměti prohlížeče a během přepisu také lokálního Python serveru.
Do souboru se zvuk nebo výsledky přepisů zapíšou jen při ručním Uložit WAV / JSON. Výsledky porovnání se po obnovení stránky ztratí.
Na serveru je poslední přepis v paměti; další přepis nahradí předchozí výsledek. Rozhovory a metadata příloh se ukládají do SQLite, obsah příloh do `.local/files/`.
Potlačení šumu, automatické zesílení a rušení ozvěny v prohlížeči jsou pro základní měření vyžádány vypnuté; headset nebo jeho ovladač mohou mít vlastní zpracování.
Hlasový režim vyžaduje rušení ozvěny a potlačení šumu zapnuté, automatické zesílení vypnuté. Skutečná podpora závisí na prohlížeči a zařízení.
Rozpoznávání používá nastavený jazyk STT nebo automatickou detekci. Výchozí šířka svazku je 5 a výchozí teplota je 0. Modely se střídají v paměti.

## Potíže

- Chybějící cuBLAS / cuDNN: dokonči `setup.cmd`, restartuj server. GPU režim se automaticky nepřepíná na CPU.
- Nedostatek VRAM: zavři aplikace vytěžující grafiku, použij turbo. CPU lze zvolit ručně, ale výsledek není GPU benchmark.
- První stahování: sleduj okno serveru, vyčkej na dokončení. Není potřeba kupovat kredity.
- Obsazený port: lze spustit `.venv\Scripts\python.exe -m mika.server --port 8766 --open`.
- Přihlášení se neotevřelo: povol pro tuto lokální stránku otevření přihlašovacího okna a klikni znovu. Nikam nekopíruj tokeny ani přihlašovací URL.
- Modely se nenačetly: stav připojení ukáže případnou chybu. Klikni **Obnovit modely**, případně znovu **Continue with ChatGPT** se stejným uloženým účtem.
- Odmítnuté čerpání nebo nedostupné předplatné: zkontroluj připojení v ChatGPT. Samotné přihlášení ještě neopravňuje čerpat tarif.
- Limit předplatného: aplikace jej nepřevádí na placené API. Vyčkej na obnovení limitu nebo pokračuj později.

Zdroje: https://github.com/SYSTRAN/faster-whisper a https://huggingface.co/Systran.
Přihlášení: https://developers.openai.com/siwc/token-sharing-open-source/sign-in
Odpovědi: https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference
Omezení: https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations

## Ověření první verze

- Prošly kontroly WAV včetně neúplné nahrávky, HTTP chyb a souběžných požadavků (`python -m unittest tests.test_backend -v`).
- Prošla kontrola PCM kódování a českého porovnávání textu (`node tests/test_frontend.cjs`).
- Na RTX 3070 prošel skutečný výpočet turbo v režimu CUDA / int8_float16, také přes HTTP server s VAD.
- VAD správně odstranilo testovací ticho; bez VAD model na tichu generoval smyšlený text.
- Uživatel ověřil velmi přesný přepis i spontánní češtiny; při cca 18 s řeči oznámil přepis 0,67 s bez VAD a 0,74 s s VAD.
- Nová verze připojení má testy PKCE/state/nonce, podpisu/audience/expirace ID tokenu, DPAPI, rotace tokenů, chyb během streamu a historie přes HTTP.
- `python -m unittest tests.test_backend tests.test_chatgpt -v` testuje syntetické identity a odpovědi, nekontaktuje uživatelský účet.
- `node tests/test_chat_frontend.cjs` ověřuje předání přepisu, výběr modelu, explicitní odeslání a zobrazení odpovědi v simulovaném DOM.
- Uživatel ověřil přihlášení skutečného účtu a příjem skutečných odpovědí ChatGPT.
- Oba hlasy vytvořily platný WAV; zpětný přepis zkušební věty Whisperem odpovídal vstupu. Barvu a přirozenost musí posoudit uživatel.
- Testy hlasu: `python -m unittest tests.test_speech -v`. Zahrnují normalizaci textu, validaci požadavků, souběh a lokální HTTP předání zvuku.
- Automatické ovládání prohlížeče nebylo dostupné. Přehrávání a ovládání hlasu v reálném prohlížeči ještě čeká na ruční ověření.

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
- V prohlížeči se řeč zachytí podle úrovně signálu a rozdělí po nastavené pauze.
  Zachová se až 0,5 s zvuku před rozpoznaným začátkem. Následný přepis používá Silero VAD z faster-whisper.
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


### Spouštění animací dvojklikem

Dvojklik nastavuj u události v **Reakcích na události → Oblasti dvojkliku**, nikoli u animace. K události přiřaď animace a případně vlastní repliku. „Celý avatar“ nezahrnuje pozadí; skupiny hlavy a trupu zahrnují odpovídající dílčí oblasti. Z více odpovídajících událostí se zvolí jedna, aby se reakce nezdvojovaly.

### Test dvojkliku na postavu

Dvojklik levým tlačítkem na avatara doplní překryvnou bublinu vlevo dole přes avatara o poslední
zásah: **vlasy**, **obličej** (případně obecná **hlava**), **hrudník**, **břicho**, **záda**, **zadek**, případně **ocas**, **levá/pravá ruka**, **levá/pravá noha** nebo **mimo**.
Strany odpovídají tělu postavy, nikoli levé a pravé straně monitoru. Výsledek
zůstane do dalšího dvojkliku nebo výměny modelu. Výsledek je viditelný přímo přes avatara i při zavřeném Nastavení.

Vlasy a obličej se rozlišují podle materiálu zasaženého trojúhelníku nebo názvu
části modelu (např. VRoid Hair, Face, Eye). Pokud tyto údaje nejsou jednoznačné,
zůstává označení hlava. Nejde o univerzální sémantické rozpoznání všech modelů.

Záda se rozlišují od hrudníku a břicha podle zadní strany trupu. Zadek zůstává
samostatnou zadní oblastí kolem pánve. Rozlišení vychází z orientace postavy, nikoli
podle směru obrazovky. Ocas se hledá podle názvů materiálů, částí modelu nebo
kostí (např. Tail či 尻尾). Funguje i pro společný skinned mesh, pokud zasažené
místo ovládají rozpoznatelné ocasní kosti. Ponytail, pigtail či twin-tail účesy
a části kabátu se jako ocas nerozpoznávají podle jejich názvu. Bez těchto vodítek
nelze ocas univerzálně odlišit od doplňků a zůstane běžné přiřazení části těla.

Zásah používá skutečné trojúhelníky modelu včetně deformace kostrou; oblast se
určuje přednostně z vah kostí v místě zásahu, jinak podle připojení ke kosti
nebo nejbližší části kostry. Trup se dále dělí podle místa zásahu vůči hrudní kosti
a aktuální ose trupu, takže dělení funguje i při natočení či předklonu. U vlasů, doplňků a volného oblečení jde o přibližné
přiřazení; průhledné otvory uvnitř textury se neposuzují po jednotlivých pixelech.
Tažení pro otáčení nebo posun se nepovažuje za dvojklik. Jednoduchý klik
zatím neprovádí žádnou další akci.

### Sledování kamery

V **Nastavení → Avatar - animace** je volba **Sledovat kameru očima a hlavou**,
výchozí vypnutá. Model plynule udržuje pohled ke kameře scény při mírném otáčení
pohledu; hlava s krkem mají omezený rozsah (celkem přibližně 32° vodorovně
a 14° svisle). Při pohledu zezadu se hlava nekroutí za kamerou.
Gesta hlavy a nahrané VRMA mají přednost před natáčením hlavy; oči mohou sledovat
dál. Vypnutí vrátí pohled do neutrálního směru a hlavu plynule do běžné pózy.

Oči používají nativní VRM Look At včetně kostí nebo výrazů podle modelu. Pokud
jej model nemá, funguje jen otáčení hlavy. Volba se ukládá na serveru nezávisle
na klidových pohybech, automatických gestech, mimice a artikulaci. Kamera scény
je místem pozorovatele; funkce nezjišťuje skutečnou polohu člověka.

### Testovací animace a automatická gesta

V **Nastavení → Avatar - animace** je **Knihovna animací · VRMA**.
Nahoře jsou vestavěná gesta s automatickým prefixem **System - **, pod odděleným
nadpisem nahrané animace s vlastními názvy. Ikony slouží k přehrání a stažení;
smazat lze pouze nahrané animace. Kliknutí na název rozbalí editor názvu,
popisu a vlastností přehrávání. Události a spouštěcí fráze patří do **Reakcí na události**.

Katalog obsahuje také **Pozdrav oběma rukama** (2,6 s, mávání s úsměvem) a
**Vysvětlování levou rukou** (4,4 s). Dosavadní vysvětlování je označeno
**Vysvětlování pravou rukou**; vlastní přejmenované názvy zůstávají zachované.
Nové animace začínají bez přiřazených událostí.

Vestavěné animace používají stejný plánovač a losování jako vlastní VRMA.
Výchozí pozdrav pravou rukou patří k oslovení, levá ruka k dokončení otázky
a ukončovací frázi. Zamyšlení a vysvětlování převezmou dřívější volbu
**Automatická gesta při čekání a mluvení**; ostatní začínají bez událostí.
Každé přiřazení lze změnit či vypnout. Vestavěné minimum opakování je 0 s,
u nahraných souborů 30 s. **Obnovit výchozí vlastnosti animací** vedle tlačítek pro návrat do klidu a test pohybů
obnoví vlastnosti všech systémových animací najednou, včetně intenzit a názvů.
Nahrané animace se nemění. Pravidla vestavěných jsou v `.local/config.json`
(`systemAnimationRules`), pravidla nahraných v SQLite; obě jsou součástí záloh.

**Návrat do klidu** zruší test; mrkání a pohyb úst zůstávají aktivní.
Každá systémová animace má v rozbaleném nastavení vlastní intenzitu 50, 100, 150
nebo 200 %, použitou při přehrání i exportu. Dosavadní společná hodnota se zachová
u dosud neupravených gest; obnovení výchozího nastavení vrací 100 %. Nahrané animace
mají intenzitu uloženou v souboru. Proporce modelu mohou vyžadovat úpravy.

Ruce mají v klidu, gestech i při tanci uvolněnou výchozí pózu: lehce pokrčené klouby prstů, postupně více
směrem k malíčku, a palec přivřený směrem do dlaně s lehce ohnutými klouby. Při pozdravu se ruka více otevře, ale zachová měkké pokrčení.
Chybějící kosti prstů jsou podporované. Vlastní pohyby prstů v importované VRMA mají před touto základní pózou přednost;
exporty systémových animací zahrnují uvolněné prsty. `node tests/test_avatar_hands.mjs` ověřuje geometrii prstů skutečného modelu.

### Blender: export a import VRMA

Každá vestavěná animace má v seznamu vpravo ikonu pro stažení VRMA.
Ikona přehrání gesto spustí; kliknutí na název otevře nastavení. Exportuje se samostatná humanoidní
kostra s animací při 30 snímcích za sekundu a intenzitě dané systémové animace, bez modelu,
textur, klidového pohupování, pružných vlasů, mimiky a artikulace. Export živou
postavu nijak nemění. Název souboru je například `mika-bow.vrma`.

První ověření v Blenderu s aktuálním doplňkem **VRM format**:

1. **File → Import → VRM (.vrm)**: otevři svoji postavu (pro tento postup VRM 1.0).
2. Nastav snímkovou frekvenci scény na **30 fps**.
3. Vyber kostru postavy a **File → Import → VRM Animation (.vrma)**: načti export.
4. Přehraj animaci na časové ose; před první úpravou je vhodné vyzkoušet přenos beze změn.
5. Pro úklonu o délce 3,6 s odpovídá rozsah **1–109** při 30 fps. Rozsah nastav podle skutečných klíčových snímků v Action Editoru.
6. **File → Export → VRM Animation (.vrma)**: ulož animaci do nového souboru.
7. V aplikaci použij **Nahrát animace** a u nahrané animace **Přehrát**.

Knihovna podporuje nahrání, přehrání, stažení a smazání souborů. Animace zůstávají
místně jako soubory v `.local/files/`, metadata jsou v SQLite `avatar_animations`;
jsou zahrnuté do běžných záloh a obnovy. Nejvýše 100 souborů, každý do 10 MiB.
Přehrává se první klip délky do 300 s, s přizpůsobením humanoidní kostře avatara.
Importované pohyby mají vlastní intenzitu uloženou v souboru. Během přehrávání se
pozastaví automatická gesta. Klidové pohupování běží dál jako základ pro plynulé
půlsekundové prolnutí do VRMA i zpět; uvnitř klipu mají přednost jeho animované kosti.
Položka **Návrat do klidu**, ruční gesto, oslovení nebo změna postavy VRMA zastaví.

Načítají se pohyby humanoidních kostí a svislý pohyb pánve. Vodorovný přesun
postavy, rotace čelistní/okulárních kostí, mimika a Look At z VRMA se nepřebírají,
aby přehrávání nenarušovalo artikulaci a vlastní výrazy asistenta. Uložené animace jsou
binární, samostatné VRMA 1.0 bez externích odkazů, modelů či textur. Chování závisí
i na proporcích postavy. Vestavěné gesto může import nahradit podle přiřazených situačních událostí níže.

Stejným tlačítkem lze nahrát binární i textový (ASCII) soubor `.fbx` s kostrou Mixamo do 32 MiB.
Mika lokálně přiřadí pojmenované kosti a uloží první klip jako binární VRMA do 10 MiB.
Převedou se rotace včetně prstů a svislý pohyb pánve. Přibalený model ani textury se neukládají.
Klip lze přehrát na jiném avatarovi, přiřadit k události nebo stáhnout jako `.vrma`.
Převod ověřuje `node tests/test_avatar_fbx.mjs`.

Textové exporty `.vrma` z [VRM Pose Maker](https://marmooo.github.io/vrm-pose-maker/) lze nahrát
stejným tlačítkem. Před nahráním vyber stejného avatara, kterého jsi použil v editoru.
Mika doplní chybějící scénu a výchozí kostru z načteného avatara a uloží samostatnou binární VRMA;
časování a data pohybu zachová. Další přehrání ani stažení už původní textový export nepotřebují.
Platí stejné limity i omezení přehrávání uvedené výše; vzhled pohybu ověř přehráním na původní postavě.
Převod ověřuje `node tests/test_avatar_pose_maker.mjs`.

Stejný výběr souborů přijímá také `.vroidpose` z VRoid Studia. Póza se převede na sekundový
statický klip s rotacemi humanoidních kostí a polohou pánve, doplní se kostrou načteného avatara
a uloží se jako binární `.vrma`, kterou lze stáhnout a dále upravovat. Nejde o trvale držený stav.
Pokud soubor obsahuje výchozí výšku pánve odvozenou z dat editoru, přesun se přizpůsobí výšce
načteného avatara a zachová se přitom například přikrčení.
Gesta rukou Natural, Grip, Open, Good, V, Gao a Index včetně jejich intenzity se převádějí přibližně;
jejich upravitelné definice jsou ve `web/vroid-hand-presets.json`. Pomocné ovladače editoru se nepřebírají.
Nepodporované pojmenované gesto ruky import odmítne s vysvětlením.
Převod ověřuje `node tests/test_avatar_vroid_pose.mjs`.
Rotace i poloha pánve se převádějí z orientace VRoid/VRM 0 do jednotných os VRMA/VRM 1;
přehrávač pak řeší verzi cílového avatara. Pózy nahrané před opravou těchto os je potřeba
znovu importovat z původních `.vroidpose`, protože knihovna už obsahuje převedené binární soubory.

Ověření: `node tests/test_avatar_vrma.mjs`, `node tests/test_avatar_vrma_ui.mjs`,
`python -m unittest tests.test_animation_library`. Volitelný skutečný test Blenderu:
po prvním JS testu spusť Blender s `--background --factory-startup --python-exit-code 1
--python scripts/check_blender_vrma.py`, potom `node scripts/check_vrma_roundtrip.mjs`.
Test používá dodanou ukázkovou postavu a soubory pouze v ignorované složce `test-output/vrma/`.
Nastavení Blenderu ani otevřený uživatelský projekt neukládá.


Při úkloně se běžné idle pohupování plynule zeslabí na 50 %. U importovaných VRMA
se stejná 50% vrstva pohybu trupu a hlavy přidává kolem přehrávané pózy i během
výdrží; začátek a konec se plynule prolínají s plným idle. Vypnutí klidových pohybů
vypne i tuto vrstvu. Export VRMA dál obsahuje pouze vlastní gesto bez idle.


Při importu se chybějící `specVersion` doplní na `1.0` až po kontrole struktury; výslovně uvedené nepodporované verze se stále odmítají.

### Náhodné a situační VRMA animace

Přiřazení patří výhradně do **Reakcí na události**. Systémové události zahrnují nečinnost, čekání na odpověď, mluvení, dokončení hlasové otázky a taneční animace při hudbě. Volba **Povolit plánované animace událostí** řídí automatické plánování; výslovné povely a náhledy jsou nezávislé. Rozsah intervalu nečinnosti dál určuje prodlevy mezi náhodnými animacemi a tanečními klipy. Odstup konkrétní události nastavuj u ní.

Plánovač respektuje aktivní rozhovor, ruční přehrávání, nahrávání, dostupnost avatara a načítání animací. Během hlasové reakce se nespouštějí vedlejší náhodná gesta. Nahrané taneční klipy potřebují BPM ve svých vlastnostech a přiřazení k události **Taneční animace při hudbě**. Tolerance BPM a rytmický pohyb zůstávají v nastavení hudby. Změna vlastností animace nemění její přiřazení k událostem.

### Přítomnost před kamerou

Jednorázově spusť `npm ci` a `npm run setup:camera`. Druhý příkaz připraví připnutý
MediaPipe runtime a model EfficientDet-Lite0 z oficiálního úložiště Google, ověří SHA-256
a uloží je do ignorovaného `web/vendor/camera/`. Za běhu se nic nestahuje z internetu.
Detekce používá běžný obrazový vstup kamery, nikoli interní sledování nebo PTZ rozhraní PIXY.

V panelu **Kamera** zapni **Místní detekci člověka**, povol přístup
prohlížeči a případně vyber kameru. Náhled i vyhodnocení běží místně bez ukládání
nebo odesílání snímků. Snímky vyhodnocuje pracovní vlákno prohlížeče přibližně jednou za sekundu.
Výchozí potvrzení přítomnosti trvá 3 sekundy, nepřítomnosti 10 sekund. Obě prodlevy i práh jistoty lze změnit.
Detekce nerozpoznává totožnost
a člověk mimo záběr nemusí být pryč od počítače.

Systémové funkce **Člověk před kamerou** (`person-present`) a **Nikdo před kamerou**
(`person-absent`) mají běžné reakce s vlastními animacemi, replikami a odstupem opakování.
Výchozí přiřazení jsou tichá a bez animací. Pokud máš vlastní uložený seznam událostí,
zůstává zachovaný: přidej položku v **Reakcích na události** a vyber příslušnou systémovou funkci.
První potvrzený člověk spustí přítomnost; úvodní prázdný záběr nespustí odchod.
Krátké výpadky nevytvářejí přechody. Nedostupná, zastavená nebo zamrzlá kamera znamená
neznámý stav, nikoli odchod. Po obnovení se stejný potvrzený stav neopakuje.

Při skrytí stránky, úspoře prostředků nebo vypnutí detekce se kamera i pracovní vlákno
uvolní. Při návratu na stránku se zapnutá detekce obnoví. Zapnuté reakce na příchod
a odchod používají společné přehrávání událostí: nová reakce přeruší předchozí reakci
včetně tanečního klipu. Platí běžná pravidla hlasového přehrávání; samotná detekce
nepřerušuje generování odpovědi ani nevynucuje zastavení běžné mluvené odpovědi.
Přechody animací používají stávající plynulé prolínání.
Při zamítnutí oprávnění či odpojení kamery použij po nápravě **Zkusit kameru znovu**.
Souběžný přístup jiné aplikace závisí na ovladači kamery. Uživatel 18. listopadu 2026
potvrdil, že detekce příchodu i odchodu s kamerou EMEET PIXY fungovala i za zhoršených podmínek.
Pozdrav můžeš nastavit jako reakci na událost **Člověk před kamerou**.

### Doplnit: společné okno pro diktování a fotoaparát

Vedle tlačítka **Témata a historie zpráv** je nabídka **Doplnit ▾** s položkami
**Diktování** a **Fotoaparát**. Obě otevírají stejné pracovní okno. Výběrem **Nástroj**
nebo příslušným hlasovým povelem lze mezi nástroji přepínat; dokud je okno otevřené,
zachová se rozepsaný diktát i hotová fotografie. Po zavření okna začne další diktát prázdný.
Nové nástroje mohou převzít stejné společné ovládání a přidat vlastní akce.

**Diktování** používá místní STT. Rozpoznanou řeč připojuje do upravitelného textového
pole, neposílá ji do LLM a automaticky ji nepředčítá. Ruční opravy a běžný výběr textu
zůstávají dostupné. **Pozastavit diktování** zastaví zápis, ale ponechá hlasové povely
pro pokračování. **Nový diktát** vyprázdní text; **Vrátit poslední změnu** vrátí poslední
rozpoznaný úsek, ruční změnu nebo vyprázdnění. **Přečíst text** využije dostupné TTS;
během předčítání se řeč nezapisuje a po skončení se obnoví předchozí stav diktování.
Bez TTS funguje diktování i kopírování, bez STT lze text upravovat ručně a používat tlačítka.
Pro hlasové diktování zapni naslouchání tlačítkem mikrofonu v horní liště.

**Fotoaparát** otevře živý náhled z kamery vybrané v nastavení přítomnosti; při prázdném
výběru použije výchozí kameru. **Vyfotit** pořídí JPEG a zobrazí hotový snímek. Okno
zůstane otevřené a fotografie se zatím nepřikládá ani neodesílá. **Přefotit** obnoví živý
náhled; původní fotografie zůstane zachovaná do pořízení nové nebo zavření okna. Kamera
se po pořízení snímku, přepnutí nástroje nebo zavření uvolní, pokud ji nepotřebuje detekce
přítomnosti. Focení funguje i při vypnuté detekci.

Společná tlačítka a výchozí povely (použije se nastavené oslovení a komunikační jazyk):

| Akce | Povel | Výsledek |
| --- | --- | --- |
| Kopírovat | „Miko, zkopíruj to“ | Celý diktát jako text nebo hotová fotografie jako obrázek PNG do schránky. |
| Pokračovat v diktování | „Miko, pokračuj v diktování“ | Obnovení zápisu do diktátu. |
| Povely | „Miko, jaké jsou tady povely“ | Přehled upravených povelů pro aktuální nástroj. |
| Pozastavit diktování | „Miko, pozastav diktování“ | Zastavení zápisu při zachování ovládacích povelů. |
| Přečíst text | „Miko, přečti mi to“ | Předčítání aktuálního diktátu. |
| Přefotit | „Miko, vyfotím to znovu“ | Návrat k živému náhledu. |
| Přiložit ke zprávě | „Miko, přilož to ke zprávě“ | Diktát se přidá za rozepsanou otázku, fotka mezi přílohy. |
| Vrátit poslední změnu | „Miko, vrať poslední změnu“ | Vrácení poslední změny diktátu. |
| Vyfotit | „Miko, vyfoť to“ | Pořízení snímku bez přiložení nebo odeslání. |
| Začít nový diktát | „Miko, začni nový diktát“ | Vyprázdnění textu; lze vrátit poslední změnu. |
| Zahájit diktování | „Miko, budu diktovat“ | Otevření nebo přepnutí na diktování. |
| Zapnout fotoaparát | „Miko, zapni fotoaparát“ | Otevření nebo přepnutí na fotoaparát. |
| Zavřít okno | „Miko, zavři okno“ | Ukončení činnosti a zavření společného okna. |

**Kopírovat** a **Přiložit ke zprávě** ponechají okno otevřené. Nic se automaticky
neodesílá; zprávu odešli běžným tlačítkem až po kontrole. V živém náhledu není kopírování
dostupné, nejprve pořiď snímek. Pro přílohy platí nastavené limity; při chybě zůstane hotová
fotografie dostupná. Při nepřístupné schránce se text označí k ručnímu kopírování;
u obrázku se zobrazí chyba. Ve webové verzi kopírování závisí na oprávnění prohlížeče ke schránce.
Desktopová verze používá nativní schránku Electronu, takže kopírování funguje i při
aktivní jiné aplikaci.

Znění a překlady všech povelů jsou upravitelné v **Reakce na události** u skupin
**Diktování**, **Foto** a **Nástroje**. Jejich `phrases.cs` a `phrases.en` jsou jediným
zdrojem hlasových frází; prázdný seznam vypne fráze, nikoli tlačítka. Výchozí hodnoty
jsou v `config.defaults.json`, vlastní hodnoty v `.local/config.json`. Starší neprázdná
knihovna dostane nové systémové povely, existující úpravy a explicitně prázdné seznamy
zůstávají zachované; záměrně prázdná celá knihovna se nedoplňuje. Editor odmítne kolizi
frází dostupných ve stejném kontextu; odlišné nástroje mohou sdílet vlastní fráze.
Přehled **Povely** i nápověda v pracovním okně vycházejí z aktuálních hodnot.

Při diktování vyslovuj povely jako samostatné promluvy s oslovením. Pouhý výskyt slov
povelu uvnitř věty se zapíše jako text. Samostatná oslovená fráze se provede a do textu
nevloží. Ostatní promluvy se v diktování neposílají do chatu ani do modelových místních
povelů. Při přepnutí nebo zavření se rozpracovaný audio úsek zahodí; opožděný výsledek
nesmí vstoupit do jiného nástroje. Psané oslovené příkazy fungují i bez STT.

Dosavadní **„Miko, zruš focení“** zůstává upravitelným ukončením fotoaparátu;
**„Miko, konec diktátu“** ukončí diktování. Společné **Zavřít okno** nebo Escape zavře
kterýkoli nástroj bez automatického kopírování či přiložení. Okno se zavře také při
skrytí stránky, úspoře prostředků nebo změně rozhovoru. Po zavření se pracovní obsah
zahodí a nové otevření začíná prázdné; dlouhodobé uchování diktátů zůstává budoucím
rozšířením. Již přiložené soubory a text vložený do otázky zavření nemaže.

V **Událostech** lze u jednotlivých akcí nadále nastavit reakce a animace. Otevření,
vyfocení i zrušení jsou samostatné akce; modelové místní povely mohou otevřít fotoaparát,
pořídit snímek nebo okno zavřít, ale samotné vyfocení již nic nepřikládá.


### Reakce na události

**Otázka - hlasový vstup dokončen** (`question-input-completed`) oznamuje dokončení rozpoznané hlasové otázky před předáním přepisu do chatu. Není to povel k ukončení nahrávání. Dřívější událost `question-end` se při načtení uloženého nastavení automaticky převede včetně vazeb stavů; přiřazené animace a vlastní úpravy zůstanou zachované.

Systémová událost **Odpověď - nemluv** (výchozí povel **nemluv**, anglicky **stop speaking**) zastaví aktuální čtení a potlačí další automatické hlasové úseky téže odpovědi. Generování textu pokračuje do chatu; poslouchání, hudba a taneční režim zůstávají zapnuté. Další odpověď se opět čte podle nastavení a umlčenou odpověď lze ručně přehrát nebo zopakovat. Událost se nastavuje jako ostatní systémové položky; v již uloženém vlastním seznamu ji zapni a nastav jí fráze. Výchozí reakce je tichá.

Systémová událost **Odpověď - zopakuj** znovu přečte celou poslední odpověď v aktuálním chatu, včetně mimiky, pohybů rtů a reakcí na emoji stejně jako při běžném čtení. Výchozí povely jsou **zopakuj** a **zopakuj to** (anglicky **repeat** a **repeat that**). Fráze, dvojklik i doprovodné repliky a animace nastavíš jako u ostatních systémových událostí. Případná doprovodná replika dohraje před opakováním odpovědi. Událost nevytváří novou odpověď modelu. V již uloženém vlastním seznamu událostí se nová systémová položka zobrazí vypnutá; zapni ji a nastav její fráze podle potřeby.

**Nastavení → Reakce na události** je společný seznam s rozbalovacími detaily. Systémové události mají pevnou funkci a název z překladů. Vlastní události mají upravitelný název a neprovádějí systémovou operaci. U každé položky nastavíš zapnutí, české a anglické spouštěcí fráze a repliky, přiřazené animace, náhodný výběr jedné nebo postupné přehrání všech, časování, odstup opakování a případné oblasti dvojkliku. Pořadí vybraných animací mění šipky. Systémová funkce smí mít pouze jednu definici a stejná fráze nesmí patřit dvěma událostem dostupným ve stejném kontextu.

Editor zobrazuje fráze a odpovědi pouze pro aktuální jazyk komunikace; druhá jazyková verze zůstává uložená a lze ji otevřít přepnutím jazyka. Spouštěcí fráze i odpovědi používají pouze aktuální jazyk komunikace, bez přechodu na druhý jazyk při prázdném seznamu. Fráze obsahují povel bez společného oslovení: nejvýše 20 frází pro každý jazyk; vyhodnocená fráze má nejvýše 80 znaků, ICU šablona nejvýše 1000 znaků. Replik je nejvýše 40 pro každý jazyk a čtou se vybraným místním TTS hlasem s hlasitostí odpovědí bez LLM. Používá se jazyk komunikace. Prázdné fráze vypnou hlasovou aktivaci; prázdné texty ponechají událost tichou a prázdné animace ponechají jen hlas nebo systémovou operaci. Při výslovném povelu odstup omezuje řeč, nikoli provedení operace. Pozdrav spojený s otázkou nevkládá samostatnou uvítací repliku.

Povel nejprve spustí svoji reakci a zároveň může začít systémová operace. I „Už poslouchám hudbu“ tak může zaznít před dokončením otevření zdroje. Neúspěch se zařadí až za celou původní repliku i animaci: **Chyba** představuje technické selhání, **Zamítnutí** odmítnutý nebo nedostupný požadavek. Každá má vlastní hlas a animace. Jejich vlastní selhání už nevyvolává další chybové události. Nová otázka, požadavek, přerušení či **Zastavit vše** zruší čekající reakce i následné opravy; již provedené operace se tím nevracejí zpět.

**Vyzkoušet reakci** přehraje aktuální hlas a pohyb bez systémové operace a bez změny odstupu skutečných událostí. Změny se ukládají automaticky; textové úpravy po krátké pauze v psaní. Výběr animací a oblasti dvojkliku jsou vedle sebe. Vlastní položky lze přidávat a mazat; systémové lze vypnout nebo změnit jejich vazbu, jejich název se neupravuje. Definice animací už nemají vlastní fráze ani spouštěče. Jedna aktivace vyvolá jednu událost.

Seznam `eventReactions` používá distribuční hodnoty z `config.defaults.json` a uživatelské hodnoty z `.local/config.json`. Prázdný seznam `[]` explicitně vypne přiřazení a nevrací výchozí hodnoty. Fráze, animační výběry, dvojkliky a intervaly opakování se nastavují výhradně u událostí. Metadata animací obsahují pouze vlastnosti pohybu a popis; jazykové profily obsahují oslovení a hlas. Historické spouštěcí klíče animací se nepodporují; jednorázový převod kamerových příkazů je popsaný výše. Zachovávají se vlastní texty, prázdné hodnoty a jazykové varianty.

### Hlasové povely animací

Povel nastavuj u události v **Reakcích na události**. Výchozí vlastní události zahrnují úklonu, přikývnutí a zamávání. Jedné události lze přiřadit více animací. Řekni například **Miko ukloň se**; do fráze napiš pouze **ukloň se**. Start a konec rozhovoru přijímají obě pořadí oslovení a fráze. Mimo otevřený hlasový rozhovor neoslovená řeč vlastní událost nespustí. Uvnitř něj fungují přesné povely i bez oslovení. Povel zmíněný uprostřed otázky vlastní událost nespustí. Porovnání je místní bez LLM a ignoruje velikost písmen, diakritiku a interpunkci. Omezená oprava jedné hláskové chyby po výslovném oslovení dál vyžaduje jednoznačnou shodu.

Seznam animací obsahuje názvy, popisy, intenzitu vestavěných gest, BPM nahraných klipů, počet opakování a korekci výšky. Tyto vlastnosti používají ruční přehrání i události. Počet opakování 1–20 přehraje celé cykly za sebou. **Korekce výšky (cm)** přijímá −100 až +100 cm nebo prázdné pole bez korekce. Po skončení pohybu plynule zmizí a nemění soubor ani klidovou polohu avatara. Zastavení nahrané animace tlačítkem přejde plynule zpět do nečinnosti.

### Kde hledat bezplatné animace

Uživatelem doporučený zdroj (poznámka z 6. listopadu 2026):
[BOOTH – 3D Motion & Animation zdarma](https://booth.pm/en/browse/3D%20Motion%20&%20Animation?max_price=0&q=vrma).
[BOOTH – Yatsuhashi Maron's shop](https://maronvtuber.booth.pm/items).
[Mixamo Animations](https://www.mixamo.com/#/?page=1&type=Motion%2CMotionPack).
[VRM Pose Maker](https://marmooo.github.io/vrm-pose-maker/).
[VRM Pose Maker documentation](https://github.com/marmooo/vrm-pose-maker#file-formats).

Stažené soubory VRMA importuj přímo do aplikace. Chybějící `specVersion` se po kontrole
struktury automaticky doplní na `1.0`; převod přes Blender kvůli této chybě není potřeba.
Přímý import původní animace TikTok_Dance Motion37 byl ověřen i uživatelem.
Ostatní kontroly formátu a limity importu zůstávají v platnosti; nejde o záruku
kompatibility všech položek v uvedené kategorii. U každé animace zkontroluj podmínky použití autora.


### Kde hledat avatary

Tip od uživatele (6. listopadu 2026):
[VRoid Hub – modely s filtrem použití ostatními uživateli](https://hub.vroid.com/en/models?is_other_users_available=1&is_downloadable=1&characterization_allowed_user=everyone).
[Free VTuber Models](https://vtubeme.com/free-vrm-avatars).

Možný zdroj bezplatných avatarů pro vyzkoušení. U konkrétního modelu ověřit možnost
stažení jako VRM a podmínky použití autora; samotný filtr neznamená, že každý model
lze stáhnout nebo libovolně používat. Stažený soubor VRM lze přidat do knihovny postav
v aplikaci.

Aplikace na správu avatarů a jejich editaci jsou:
[VTuber Maker](https://store.steampowered.com/app/1368950/VTuber_Maker/).
[VRoidStudio](https://vroid.com/en/studio).

V **Nastavení → Nastavení aplikace → Pozadí a orámování** vyber styl pozadí: **Transparentní** zobrazuje průhledné pozadí bez rámečku, **Dle aplikace** původní gradient s tenkým rámečkem, **Celá obrazovka** rozšíří rozhovor pod horní lištou na celou šířku okna s průhledným pozadím avatara a **Obraz** nabízí obrázek z místní knihovny PNG/JPG/WebP a výběr rámu obrazu. Změny se projeví ihned a ukládají se na serveru; obrázky jsou součástí záloh. Výběr Rám obrazu nabízí Bez rámu a rám 01. Dekorativní rám přesahuje oblast avatara o odsazení elementu `main`: na desktopu o 24 px nahoře a dole a 32 px vlevo a vpravo (celkem +48 px na výšku a +64 px na šířku). Na užším displeji přebírá aktuální odsazení stránky. Rám obrazu nemění záběr avatara ani rozvržení obsahu. Obrázky vyplňují plochu se zachováním poměru stran a mohou se oříznout.

### Režim zobrazení Jarvis

V **Nastavení → Nastavení aplikace → Zobrazení** vyber režim **Avatar** nebo **Jarvis**. Po návratu do režimu Avatar se načte naposledy vybraný VRM model. Při zvoleném režimu Jarvis se v témže bloku zobrazí odpovědi na pohybové příkazy. Přepnutí jazyka komunikace otevře druhou uloženou verzi. Texty podporují stejné ICU šablony jako reakce na události. Každý neprázdný řádek představuje jednu náhodně vybíranou variantu; použije se jazyk komunikace bez přepnutí na druhý jazyk při prázdném poli. Prázdné pole znamená ticho. Je-li vybraný Jarvis, u vlastních událostí s alespoň jednou přiřazenou animací tyto texty nahrazují původní text i hlasový zvuk reakce. Kosterní animace se přeskočí. Systémové události a vlastní události bez animací používají své běžné reakce. Nastavení se ukládá do `.local/config.json`; distribuční výchozí hodnoty jsou prázdné. Rozpoznání a výběr odpovědi probíhají místně bez LLM.

**Jarvis** zobrazuje hologram mimo knihovnu VRM modelů. Celý hologram tvoří planeta Země, prostorové zvukové vlny, prstenec z krychlí a světelné body rozmístěné v objemu; nepoužívá VRM ani kostru. Každý hlasový prstenec tvoří tři otevřené zvlněné pásy s jemnou sítí; mají hloubku i při pohledu z boku. Při řeči se objevují kratší nepravidelné vlnky a lokální trhání sítě. Scénu doplňují čtyři tenké technické kružnice, 2 600 světelných teček zahuštěných u hlasových prstenců a tlumená záře, která v klidu pomalu kolísá a při řeči zesílí. Celá scéna používá společné prostorové otáčení a perspektivní projekci. Krychle mají stínované stěny a svítící hrany; planeta zakrývá vzdálenější části hologramu. Vykreslování přednostně používá WebGL 2: pohyb částic, deformace prstenců, osvětlení a prostorová projekce se počítají v GPU shaderech. Geometrie se nahrává jednou, bez textur a dodatečných obrazových bufferů; při nečinnosti CPU předává pouze parametry animace. Není-li WebGL 2 dostupné, použije se původní Canvas 2D. Při jeho výběru se lidská postava nenačítá. Vnější vlny reagují na připojený mikrofon (ruční i průběžné naslouchání), vnitřní na přehrávaný hlas Miky včetně streamovaného TTS. Mikrofon sám nezapíná. Planeta se otáčí ve všech třech osách, s jasnými předními a tlumenými zadními obrysy kontinentů nad jemnou drátěnou sítí. Mapová data jsou přibalená v `web/assets/jarvis/earth-coastlines.json` a nevyžadují internet.

Při přiblížení nebo zvětšení okna WebGL automaticky přepíná na podrobnější pobřeží v `web/assets/jarvis/earth-coastlines-detail.json` (5 128 bodů místo 2 797). Obě geometrie připraví jednou; při změně velikosti pouze vybere GPU buffer. Přepnutí zohledňuje hustotu pixelů displeje a má odstup mezi zapnutím a vypnutím detailů, aby mapa při drobných změnách velikosti neblikala. Canvas 2D zachovává úspornou mapu.

Tažením myší otáčej celým hologramem, **Shift + tažení** jej otáčí v rovině obrazovky a kolečko mění jeho velikost. Automatické otáčení planety se při manipulaci pozastaví a po krátké prodlevě plynule pokračuje. Po zaměření hologramu lze použít šipky, **+/-** a **Home**. **Reset pozice** v části **Zobrazení** obnoví pohled. Úpravy se uchovávají po dobu otevření stránky i při přepínání režimů. **Automatické otáčení planety** se ukládá samostatně a volba **Zobrazit Jarvise nebo avatara** ovládá viditelnost obou režimů. V režimu postavičky na ploše funguje i hologram; při proklikávání lze ovládání myší odemknout vypnutím proklikávání. Základní reakce na dvojklik podporují oblasti Celý avatar a Mimo avatara. Kosterní animace a nastavení těla, osvětlení či podstavce pro Jarvis neplatí; hlasové reakce pokračují. Pozadí a orámování jsou společné pro oba režimy.

Jarvis respektuje omezení pohybu a pozastaví vykreslování při skrytí či úsporném režimu. Při vypnutí zobrazení nebo přepnutí na režim Avatar uvolní GPU geometrii a shadery a zmenší kreslicí buffer. Úsporný režim navíc řízeně uvolní WebGL kontext, pokud to prohlížeč podporuje; po návratu se scéna obnoví. Základní geometrie včetně obou podrobností pobřeží má přibližně 2,17 MiB; další paměť spotřebují kreslicí buffer a ovladač podle velikosti okna a hustoty pixelů. Dosavadní nastavení pozadí Jarvis se při načtení převede na režim Jarvis se zapnutým zobrazením a transparentním pozadím. Barevná varianta aplikace Jarvis zůstává samostatná.

Jarvis je funkční základ pro další rozšiřování holografického zobrazení. Jeho vzhled, reakce na zvuk a interakce budeme dále postupně rozvíjet podle používání a domluvy s uživatelem; konkrétní rozšíření a jejich priority zatím nejsou pevně stanovené. Záměr dalšího rozvoje je vedený ve [FUTURE_WORK.cs.md](FUTURE_WORK.cs.md). GPU renderer a shadery obsahuje `web/jarvis-webgl.js`, referenční Canvas renderer a geometrii pro výběr myší `web/jarvis-scene.js`, zvukové vstupy, ovládání a běh animace `web/jarvis.js`. Skutečnou kompilaci shaderů, porovnávací snímky a obnovu kontextu ověřuje `node scripts/check_jarvis_webgl.cjs`; výsledky ukládá do `test-output/jarvis-webgl/`. Tento test používá Electron a nenahrazuje měření celkové spotřeby CPU ve Firefoxu.

### Stíny a barevné úpravy avatara

Stíny avatara používají ve výchozím nastavení mapu 4096 × 4096 (s omezením podle možností grafiky), přesnější pokrytí postavy a filtrované hrany. Parametry `avatarShadowQuality` lze upravit v `.local/config.json`; distribuční hodnoty jsou v `config.defaults.json`. Vyšší rozlišení zvyšuje nároky na grafickou paměť a vykreslování.

Vedle jasu osvětlení v nastavení Avataru lze upravit kontrast a sytost barev od 0 do 200 %. Hodnota 100 % zachovává původní vzhled; sytost 0 % zobrazuje avatara černobíle. Změny se projeví ihned, ukládají se na serveru a nemění pozadí ani ovládací prvky.

### Stavy postavy

**Nastavení → Stavy** obsahuje zpočátku prázdnou upravitelnou knihovnu. Libovolný stav lze přidat, přejmenovat nebo odebrat; aplikace nemá žádné konkrétní stavy zabudované v kódu. Každý stav vybírá volitelnou úvodní animaci, animaci trvání (smyčku nebo drženou jednosnímkovou pózu), ukončovací animaci, spouštěcí a ukončovací události z Reakcí na události a dva nezávislé přepínače: vypnutí průpovídek a vypnutí idle pohybů (průběžných klidových pohybů i plánovaných idle událostí). Odkazy na události používají stabilní ID definic; chybějící události nebo animace zůstávají viditelné, aby šlo přiřazení opravit nebo zrušit. Událost může spouštět jen jeden stav a nemůže stejný stav zároveň spouštět i ukončovat.

Aktivní je vždy jeden stav. Spouštěcí událost nahradí aktuální stav; ukončovací událost vrátí Miku do běžného chování. Opětovné spuštění stejného stavu jeho animaci nerestartuje. Dočasné reakce, řeč, ruční animace a tanec mají přednost před animací stavu, která potom pokračuje. Vypnutí průpovídek se týká automatických průpovídek, nikoli rozhovoru nebo odpovědí na události. Definice se ukládají do `.local/config.json` pod `companionStates`, s prázdnou distribuční výchozí hodnotou v `config.defaults.json`. Aktivní stav je dočasný a při obnovení stránky se vymaže. Změny se ukládají automaticky; odebrání nebo změna aktivní definice se ihned projeví v chování. Náhled události aktivní stav nikdy nemění.

Úvodní a ukončovací klipy se přehrají jednou. Pokud nejsou vybrané, použije se **Úvodní přechod (sekundy)** nebo **Ukončovací přechod (sekundy)** v rozsahu 0–60 s, výchozí 1 s; nula znamená okamžitou změnu. Čas se uchová i při zvolené animaci, ale pole je tehdy neaktivní. Při nahrazení stavu se nejprve dokončí výstup původního stavu a potom vstup nového. Mezi klipy se drží závěrečný snímek, včetně výšky pánve. Přerušení prioritní činností zruší rozběhnutý přechod; potom se obnoví animace trvání bez opakování úvodu. Chybějící nebo nečitelný vstupní či výstupní klip použije náhradní čas přechodu. Prolínání neřeší IK, kolize ani kontakt se zemí.

Distribuční definice stavů patří do `web/assets/states/catalog.json` pod pole `states`; katalog je zatím prázdný. Používají stejná pole jako uživatelské stavy a ID s prefixem `builtin-`. Jejich animace patří do katalogu `web/assets/animations/catalog.json`, na který stav odkazuje pomocí ID. Katalog stavů se použije pouze bez explicitní uživatelské knihovny `values.companionStates`. První úprava uloží celou knihovnu jako uživatelskou verzi; úpravy i odebrání položek, včetně prázdného seznamu, zůstanou zachované při aktualizaci distribučního katalogu. Starší definice bez nových polí zůstávají platné. Příklad položky katalogu (ID animací nahraď skutečnými):

```json
{
  "id": "builtin-sitting",
  "name": "Sitting",
  "entryAnimation": "builtin-sit-down",
  "animation": "builtin-sitting-pose",
  "exitAnimation": "builtin-stand-up",
  "entryDuration": 2,
  "exitDuration": 2,
  "startEvents": [],
  "endEvents": [],
  "disableRemarks": false,
  "disableIdle": true
}
```
