# Spuštění, instalace a první kroky

[Přehled dokumentace](../README.cs.md)

Lokální web pro Windows a NVIDIA GPU. Místní rozpoznávání řeči funguje bez účtu a API klíče.
Rozhovor i přegenerování jazykových šablon používají poskytovatele a model zvolený v nastavení.
ChatGPT využívá Sign in with ChatGPT a limity připojeného předplatného. Ollama běží samostatně
na počítači. Při místním přepisu zůstávají nahrávky mikrofonu v počítači. Při výběru
ElevenLabs se zvukové úseky posílají online k přepisu. První použití místního rozpoznávače
stahuje váhy vybraného modelu z Hugging Face.

## Spuštění

Na jednom portu může běžet pouze jedna instance serveru. Před spuštěním nové verze ukonči starý server pomocí Ctrl+C; jinak může prohlížeč načíst nové soubory stránky, ale staré nastavení z paměti běžícího procesu. Obsazený port se při startu odmítne ještě před načtením úložiště.

1. Při první instalaci spusť `setup.cmd` ([Python 3.13](https://www.python.org/downloads/) a internet). Základ instaluje [Piper](https://github.com/OHF-Voice/piper1-gpl) s českým ženským hlasem Kasandra a anglickým ženským hlasem Amy (oba medium); neinstaluje Whisper STT ani XTTS.
2. Spusť `start.cmd`. Otevře se http://127.0.0.1:8765/.
3. Pro hlasový vstup nainstaluj STT v **Nastavení → Hlasové komponenty**. Při první instalaci lze alternativně spustit `setup_stt.cmd` a restartovat Miku. Povol mikrofon v Edge / Chrome, vyber headset a klikni **Připojit mikrofon**. Psaný rozhovor a řeč Piperu fungují bez STT.

Po aktualizaci projektu, která mění `requirements.txt`, spusť znovu `setup.cmd`, aby se nainstalovaly odpovídající verze knihoven. Pokud používáš desktopovou aplikaci, průběžnou detekci řeči Silero nebo funkce kamery, při změně `package-lock.json` obnov závislosti pomocí `npm ci` a podle používané funkce spusť `npm run setup:desktop` nebo `npm run setup:camera`.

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

V **Nastavení → Hlasové komponenty** jsou samostatné karty pro Whisper STT a XTTS. Zobrazují přítomnost prostředí a modelů, orientační velikost stažení a instalace, požadované volné místo a skutečně obsazené místo prostředí a zachovaných modelů. Odhady jsou rezervy pro plánování, nikoli přesně změřené kompletní instalace všech volitelných enginů; katalog je v `data/components.json`. Pevné odkazy se při měření obsazeného místa počítají jednou v každé složce. Sdílení s další mezipamětí může snížit prostor skutečně uvolněný odinstalací. Velikosti se měří na pozadí při prvním otevření, po operaci a po ručním obnovení.

**Nainstalovat komponentu** nebo **Opravit nebo opakovat instalaci** spustí jednu operaci na pozadí. Rozhraní průběžně zobrazuje kroky a výstup instalátoru, u ověřovaného stahování modelu XTTS také počet stažených bajtů. Pokud instalátor přesné bajty nehlásí, indikátor zůstává neurčitý. Úplný protokol je v `logs/component-*.log`; stav poslední operace v `.local/component-operation.json` umožní po restartu upozornit na přerušení a nabídnout opakování. Instalace STT z aplikace zahrnuje vybraný lokální model Whisper. Při zvoleném online přepisu stáhne výchozí model Whisper a zachová výběr online přepisu; samostatný `setup_stt.cmd` dál instaluje pouze prostředí. Před instalací se kontroluje volné místo. Souběžné hlasové zpracování nebo stahování modelů zabrání změně prostředí; psaný rozhovor zůstává dostupný.

**Odinstalovat prostředí** odstraňuje pouze výchozí spravované `.local/stt-venv` nebo `.local/xtts-venv`. Zachová modely, nahrané originály i hotové zvukové varianty a vlastní výběr hlasu. Komponentu současně vypne přes `componentManagement.disabled` v `.local/config.json`; úspěšná instalace ji opět zapne. Tím se zabrání okamžitému automatickému stažení odstraněného XTTS nebo návratu k původnímu STT v `.venv`. Výchozí prázdný seznam je v `config.defaults.json`; explicitní prázdná hodnota se nepřepisuje. Hlavní `.venv`, vlastní cesty, sdílená prostředí a adresářové odkazy se tímto ovládáním nemažou.

**Promazat sdílenou cache** vymaže instalační balíčky `pip` v `.local/component-cache/pip`, které používají Whisper a XTTS. Tuto akci lze spustit se zachovaným prostředím i po jeho odinstalaci. Další instalace nebo oprava podle potřeby balíčky stáhne znovu. Před čištěním dokonči případnou instalaci spuštěnou mimo Miku.

**Odstranit stažené modely** odstraní modely vybrané komponenty ve výchozím spravovaném umístění a vypne ji do další instalace. **Odstranit modely Piperu** odstraní stažené hlasy Piperu. Při dalším použití Piper stáhne vybraný hlas znovu. Změna poskytovatele STT, LLM nebo TTS soubory nemaže. Modely Ollamy spravuje samotná Ollama.

**Stav ověření:** správa komponent je implementovaná a automatické testy pokrývají HTTP ochrany, průběh a chyby, opakování, souběh operací, zachování zvuků a nastavení i zákaz automatické reinstalace odinstalovaného XTTS. Samostatně je ověřený čistý základ a syntéza oběma hlasy, viz měření níže. Úplné nové instalace všech volitelných enginů, ruční vizuální kontrola a provoz po instalaci na čistém počítači dosud ověřené nejsou. Zbývající práci eviduje [FUTURE_WORK.cs.md](../FUTURE_WORK.cs.md).

### Velikost čistého základu

Dne 17. listopadu 2026 byla vytvořena oddělená čistá instalace na Windows s Pythonem 3.13.7, bez Whisperu a XTTS, stažených kamerových komponent, experimentálních dat a osobních nastavení či historie. Import serveru a skutečná syntéza oběma hlasy prošly bez volitelných enginů.

| Část | Velikost souborů | Obsazené místo |
|---|---:|---:|
| Prostředí Pythonu `.venv` | 177,72 MiB | 184,02 MiB |
| Kasandra medium a Amy medium | 120,87 MiB | 120,88 MiB |
| Celý měřený základ včetně aplikace | **313,07 MiB** | **319,83 MiB** |
| Hostitelská instalace Pythonu, započtená samostatně | 145,10 MiB | 153,60 MiB |

Součet souborů základu a použitého hostitelského Pythonu je **458,17 MiB**. Virtuální prostředí závisí na tomto Pythonu: nejde o hotový samostatný instalátor ani měření desktopového obalu nebo instalaci na čistém počítači. Alokace je měřena přes Windows `FileStandardInfo`, se zohledněním pevných odkazů uvnitř jednotlivých složek; součty různých složek neodečítají případné sdílení mezi nimi. Přesné hodnoty a verze skutečně nainstalovaných závislostí eviduje [záznam měření](base-install-measurement.json). Měření lze zopakovat příkazem `.\.venv\Scripts\python.exe -m scripts.measure_base_install --directory test-output/clean-base-new`; cílová složka musí být nová, stažení vyžaduje internet. Výstupy jsou v `test-output/`, protokoly v `logs/`.

Knihovny jsou v `.venv`, modely v `models`. Instalátor nemění globální Python ani ovladač NVIDIA.
V tomto pracovním prostředí už jsou knihovny i model turbo připravené; můžeš rovnou spustit `start.cmd`.
Webové rozhraní běží na PC na adrese `127.0.0.1`. Pro [telefon s Androidem](mobile.cs.md)
a [Quest](avatar.cs.md#mika-na-meta-quest-3s) můžeš zapnout samostatná rozhraní HTTPS.
Server ukonči Ctrl+C v jeho okně. Není nutné instalovat Ollama, Piper, FFmpeg ani avatara.

## Stav hlasových modelů a přehrávání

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

## Nápověda v aplikaci

Tlačítko **Nápověda** je dostupné v horní liště rozhovoru. Otevře posuvné okno se záložkami
**Readme**, **Další plány** a **Povely**. Readme nabízí úvod a témata dokumentace v jazyce rozhraní.
Odkazy v seznamu kapitol nahoře přejdou na příslušný nadpis otevřené stránky.
Další plány zobrazují Future Work s odkazy na otevřené úkoly vlevo a odložené vpravo. Na úzké
obrazovce jsou oba seznamy pod sebou. Readme a Další plány se načítají přímo ze souborů
`README`, `FUTURE_WORK` a témat v adresáři `docs/` v odpovídající jazykové verzi.

Povely zobrazují aktuální hlasové a psané příkazy podle jazyka rozhovoru a nastavení. Zobrazují
také systémové události bez spouštěcí fráze v aktuálním jazyce. U těchto událostí je ve sloupci s
povelem pomlčka. Kliknutím na název akce otevřeš nastavení její reakce. Okno zavřeš tlačítkem
**Zavřít** nebo klávesou Escape.
Po posunutí obsahu se dole uprostřed zobrazí tlačítko **Nahoru**, které vrátí otevřenou záložku
na začátek.

## Zásadní požadavek: nezávislé volitelné komponenty

Trvalý požadavek aplikace, potvrzený 18. listopadu 2026: LLM (rozhovor), STT (přepis řeči), TTS (syntéza řeči) a vizuální avatar musí být navzájem nezávislé volitelné komponenty. Chybějící instalace, model, připojení nebo vypnutí jedné komponenty nesmí blokovat spuštění aplikace ani ostatní dostupné funkce. Tento požadavek musí zůstat zachovaný při dalším vývoji.

- Základ animované postavičky musí fungovat i bez LLM, STT a TTS současně: místní psané povely, ruční ovládání, animace a nakonfigurované události nepotřebují konverzační ani hlasové modely.
- V **Nastavení → AI model a chat (LLM)** lze vypnout jazykový model. Mika dál zpracovává psané i hlasové místní povely, například nastavené spouštěcí fráze, místní příkazy pro práci s pamětí a podporované přímé dotazy na kalendář. Hlasové povely vyžadují zapnuté STT. Vypnutí LLM přeruší probíhající požadavky na model, včetně generování odpovědí, souhrnů a překladů, a pozastaví třídění témat.
- Bez STT zůstávají dostupné psané povely a ovládací prvky. Bez TTS se neprovádí syntéza hlasových odpovědí; provedení povelu ani animace nesmí na hlas čekat.
- Bez načteného nebo zobrazeného avatara musí zůstat použitelné ostatní zapnuté komponenty. Požadovaným příkladem je hlasový asistent s LLM + STT + TTS bez vizuální postavy; přehrání animace nesmí být podmínkou dokončení rozhovoru nebo povelu.

**Ověřený stav:** kontrola kódu a automatické diagnostické testy ověřily místní psané povely při odpojeném ChatGPT, zpracování psaných povelů bez inicializace mikrofonu a Whisperu, dokončení animace bez dostupného hlasového přehrávání a import serveru při zablokovaných modulech STT/TTS. Čistá instalace bez všech těchto komponent ani úplný provoz LLM + STT + TTS bez avatara zatím nebyly tímto ověřením pokryty; druhá varianta je zde závazným požadavkem, nikoli tvrzením o dokončeném ověření. Psané povely zadávej do pole otázky podle přehledu **Povely**, včetně nastaveného oslovení, například `Ahoj Miko`.

## Aktuální stav implementace

Stav k 4. prosinci 2026. Mika podporuje rozhovor přes ChatGPT nebo Ollamu, společné pracovní okno pro diktování a focení a volitelné monitorování limitů Codexu. K dispozici je také detekce přítomnosti, správa vlastních podstavců a volitelných hlasových komponent a obnovení po úspoře prostředků.

- Historie rozhovorů, zálohy, automatické souhrny se zdroji a ručně spravovaná paměť jsou implementované.
- Témata, dávkové třídění a souhrny na pozadí s limity pomocných dotazů, stránkovaná historie a ruční hromadná správa jsou implementované.
- Mazání zpráv a rozhovorů je měkké, zachovává přílohy; samostatné trvalé vyčištění ukazuje počet zpráv a vyžaduje potvrzení.
- Přesné místní povely fungují bez modelu; volitelné modelové nástroje rozpoznávají volné formulace událostí, hudby, tance a paměťových operací v běžném požadavku rozhovoru.
- Mapování emoji odpovědí lze upravovat včetně mimiky, vestavěných gest a nahraných animací VRMA; editor umožňuje náhled animace.
- Dostupné jsou profily osvětlení avatara, směrové stíny, jas, síla stínů a ovládání FPS. Prostorová prostředí zůstávají odložená.
- Pro přepis lze zvolit místní Whisper nebo ElevenLabs. Pro syntézu jsou dostupné Piper, XTTS a ElevenLabs, včetně průběžného čtení.
- Hlasové projevy lze vygenerovat z textu přes ElevenLabs a uložené varianty přehrávat i offline.
- Levý panel zobrazuje události z Google Kalendáře, jmeniny a státní svátky.
- Vývojové úlohy lze zadávat hlasem nebo textem agentům Claude Code, Codex a GitHub Copilot.

Zbývající implementaci, nahlášené chyby a dohodnutá rozšíření eviduje [FUTURE_WORK.cs.md](../FUTURE_WORK.cs.md).

## Co zatím neobsahuje

Textová odpověď modelu se přijímá streamovaně a lze ji lokálně přečíst. Hlasový režim ukončuje úseky podle pauz, ne podle gramatické úplnosti vět. Avatar už je připojený; dlouhodobá automatická paměť a import běžných chatů z ChatGPT zatím zbývají.
[Faster-whisper](https://github.com/SYSTRAN/faster-whisper) je implementace [Whisperu](https://github.com/openai/whisper); sama výměna implementace nezaručuje přesnější přepis.
Parakeet přidáme jako další rozpoznávač, pokud bude třeba; tento prototyp jej zatím neobsahuje.

## Potíže

- Chybějící cuBLAS / cuDNN: dokonči `setup.cmd`, restartuj server. GPU režim se automaticky nepřepíná na CPU.
- Nedostatek VRAM: zavři aplikace vytěžující grafiku, použij turbo. CPU lze zvolit ručně, ale výsledek není GPU benchmark.
- První stahování: sleduj okno serveru, vyčkej na dokončení. Není potřeba kupovat kredity.
- Obsazený port: lze spustit `.venv\Scripts\python.exe -m mika.server --port 8766 --open`.
- Přihlášení se neotevřelo: povol pro tuto lokální stránku otevření přihlašovacího okna a klikni znovu. Nikam nekopíruj tokeny ani přihlašovací URL.
- Modely se nenačetly: stav připojení ukáže případnou chybu. Klikni **Obnovit modely**, případně znovu **Continue with ChatGPT** se stejným uloženým účtem.
- Odmítnuté čerpání nebo nedostupné předplatné: zkontroluj připojení v ChatGPT. Samotné přihlášení ještě neopravňuje čerpat tarif.
- Limit předplatného: aplikace jej nepřevádí na placené API. Vyčkej na obnovení limitu nebo pokračuj později.

Váhy faster-whisperu publikuje [SYSTRAN na Hugging Face](https://huggingface.co/Systran).
Přihlášení: https://developers.openai.com/siwc/token-sharing-open-source/sign-in
Odpovědi: https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference
Omezení: https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations
