# Nastavení, profily a soukromí

[Přehled dokumentace](../README.cs.md)

## Telefon s Androidem

V **Nastavení → Telefon s Androidem** vyber adresu počítače a spusť [párování](mobile.cs.md#instalace-a-připojení).
Tady také odebereš přístup jednotlivým telefonům, obnovíš seznam poznámek nebo zastavíš přístup
všem telefonům. Sdílení rytmu platí do zavření Miky. [Souhrny z hodinek](mobile.cs.md#na-cestách)
se k otázkám přidávají jen po zapnutí zvláštní volby.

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

Distribuční výchozí hodnoty jsou v [`config.defaults.json`](../config.defaults.json), který je součástí repozitáře v jeho kořeni. Jeho úpravou lze změnit defaulty bez zásahu do Pythonu, JavaScriptu nebo nového sestavení balíčku avatara; poté restartujte server a znovu načtěte stránku. `settings` obsahuje všechny společné předvolby, jazykové profily a pravidla vestavěných animací; `device` předvolby konkrétního prohlížeče; `animationRules` defaulty nahraných animací; `server.port` výchozí port (parametr `--port` má přednost); `homeAssistant` počáteční volby připojení. Do distribuovaného souboru nikdy nevkládejte přístupové tokeny: použijte formulář chráněného připojení Home Assistant.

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
| `startMs` | 160 ms; 10–1000 | Doba zvuku nad prahem nutná pro zahájení řeči. Krátké poklesy mohou v součtu trvat až polovinu této doby a do hlasu se nezapočítají. Zvyšte proti nárazům; snižte pro krátké, tiché povely. |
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
Textové rozhovory, souhrny a výslovně uložené údaje v paměti se ukládají do SQLite; automatické odvozování paměti zůstává v [FUTURE_WORK.cs.md](../FUTURE_WORK.cs.md).

## Vzhled aplikace

Na stránce rozhovoru otevři **Nastavení → Nastavení aplikace → Vzhled**.
Vyber **Tmavý / Světlý** motiv a barevnou variantu **Fialová, Jantarová, Modrá, Růžová, Šedá, Tyrkysová nebo Zelená**.
Varianta **Šedá** používá odstíny šedé pro plochy, text, ovládací prvky i hologram. Významové barvy stavů, například chyb a nahrávání, zůstávají barevné.
Varianta **Tyrkysová** používá odstíny režimu zobrazení Jarvis. V tmavém motivu má téměř černý základ a akcent v tyrkysové barvě. Funguje i ve světlém motivu a lze ji vybrat nezávisle na pozadí avatara.
Změna se projeví hned v celé aplikaci včetně formulářů, chatu, Markdownu, stavů, notifikací a pozadí avatara.
Kruhová podoba Jarvise včetně záře přebírá odstín z vybrané barevné varianty. Varianta **Tyrkysová** zachovává jeho původní odstín.
Nemění osvětlení ani materiály samotného VRM modelu.

Volby `themeMode` a `themeColor` jsou uložené ve společném serverovém `config.json` a zálohách.
Další otevřená stránka je převezme při načtení stejně jako ostatní nastavení.
Pro první vykreslení se používá malá kopie posledního motivu v `localStorage` (`hlas.theme.v1`),
kterou po načtení přepíše nastavení ze serveru. Nejde o jediné úložiště vzhledu.
Výchozí motiv je tmavý se zelenou variantou. Témata nepotřebují žádnou CDN nebo další službu.

Ověření: `node tests/test_theme.cjs` kontroluje všech deset kombinací a kontrast hlavních textů,
tlačítek a chyb alespoň 4,5:1; `tests/test_settings_view.cjs` kontroluje okamžitou změnu a uložení mezi stránkami.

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
Profil se nepřebírá automaticky z běžného ChatGPT a nevyplňuje se automatickými odhady. Je oddělený od [paměti používané napříč rozhovory](conversation.cs.md#souhrny-a-paměť).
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

## Automatická úspora prostředků a oznámení Windows

V **Nastavení → Úspora prostředků** zvol **Vypnuto** (výchozí), **Automaticky ve Windows** nebo **Trvale úsporný režim**. Volba se ukládá jako `resourceMode` do `.local/config.json`. Automatika nezávisí na fokusu Firefoxu: každé 3 sekundy sleduje zátěž jiných procesů přes nativní čítače Windows. Výchozí podmínky jsou nejméně 60 % 3D zátěže nebo 85 % celkového CPU při jiné aplikaci v popředí po dobu 6 sekund, případně méně než 768 MiB volné VRAM NVIDIA. Spotřeba CPU při jiné aplikaci v popředí je odhad zátěže počítače, nikoli přesné přiřazení spotřeby této aplikaci. Procesy Miky a jejich potomci se z detekce 3D vylučují; běžné prohlížeče a systémová plocha se výchozím seznamem ignorují.

Do **Hry, které mají vždy dostat přednost** lze zadat názvy `.exe`, každý na samostatný řádek (`resourceGames`). Jejich běh spouští úsporu při nejbližší kontrole i bez vysokého vytížení. U zadané hry nebo procesu rozpoznaného podle 3D zátěže se prostředky neobnovují během menu, načítání ani Alt+Tab: čeká se na ukončení procesu a poté na nastavenou dobu klidu (výchozí 45 sekund). Bez dostupných GPU čítačů zůstávají funkční zadané hry a CPU; měření volné VRAM vyžaduje dostupnou NVIDIA NVML. Automatika je reakce na měřenou zátěž, nikoli záruka, že hra nikdy nenarazí na nedostatek paměti. Selhání přidělení paměti při hlasovém zpracování vyvolá v automatickém režimu okamžité pozastavení a následný úklid, bez automatického opakování neúspěšného požadavku.

Úspora zastaví naslouchání, hlasové přehrávání, hudební analýzu a přípravu zvukových projevů, přeruší pracovní procesy Whisperu a XTTS a uvolní hlasové modely. Avatar ztratí svůj WebGL kontext řízeně, pokud to prohlížeč podporuje, aby uvolnil také GPU textury a geometrii. CPU kopie postavy zůstává pro návrat; nejde o vypnutí celého Firefoxu ani záruku nulové spotřeby VRAM ovladače. Backend, uložená data a plánované připomínky pokračují. Po návratu se obnoví obraz a dříve zapnuté naslouchání. Whisper se připraví při obnovení naslouchání a vybraný hlas při zapnuté volbě **Povolit přehrávání hlasu**. Výslovné **Zastavit vše** během úspory zruší automatický návrat naslouchání.

Pracovní procesy Whisperu a XTTS jsou ve Windows chráněny samostatnými Job Objects s automatickým ukončením při zániku serveru. Ochrana se připojuje před spuštěním kódu pracovního procesu; zahrnuje také jeho potomky, například další Python spuštěný prostředím venv. Při pádu nebo násilném ukončení serveru je Windows ukončí i bez provedení aplikačního úklidu, takže nemohou dál držet hlasové modely ve VRAM. Pokud ochranu nelze připojit, pracovní proces se ukončí ještě před načtením modelu a požadavek ohlásí chybu. Ochrana funguje nezávisle na úsporném režimu; neukončuje prohlížeč ani jiné aplikace a neřeší závady grafického ovladače. Aktivuje se po restartu aktualizovaného serveru.

Dočasný stav před úsporou zůstává pouze v paměti stránky; nezapisuje se do konfigurace ani úložiště prohlížeče a nepřežije obnovení stránky. Po návratu se obnoví dříve běžící analýza hudby z mikrofonu nebo nativního zdroje a tanec podle aktuální volby. Skrytá stránka s obnovou hudby počká na zobrazení; sdílený zvuk vyžaduje kliknutí na **Spustit analýzu hudby** a nové potvrzení sdílení. Ručně spuštěná opakovaná animace začne znovu s plynulým náběhem. Kamera zůstává v paměti a odpočty náhodných animací a průpovídek se pozastaví. Rozmluvená odpověď, nahrávání ani jednorázové gesto se neobnovují. Změny nastavení a výslovné zastavení mají přednost před dočasným stavem; **Zastavit vše** zruší také návrat hudby a ruční animace.

Mika použije oznámení Windows automaticky, když nemůže [přečíst připomínku nahlas](calendar-and-weather.cs.md#připomínky).
Oznámení jsou tichá, obsahují text připomínky a po kliknutí otevřou místní aplikaci. Při prvním
oznámení vznikne zástupce **Mika Local Assistant** v nabídce Start. Při chybě se oznámení zkusí
odeslat znovu po 60 sekundách a chyba se zobrazí v nastavení. Tlačítko **Otestovat oznámení Windows**
ověří příjem systémem. Viditelnost banneru závisí na oprávněních a režimu Nerušit. Povol Miku
v prioritních oznámeních Windows, pokud mají bannery procházet během hry. Server musí běžet a počítač
musí být vzhůru.

V rozbalovací části **Automatická úspora prostředků** lze za běhu nastavit pět hlavních hodnot: **Doba trvání zátěže před úsporou** (`resourceEnterSeconds`, výchozí 6 s, rozsah 0–120), **Doba klidu před obnovením** (`resourceResumeSeconds`, výchozí 45 s, rozsah 0–600; nula obnoví funkce při nejbližší kontrole, obvykle do 3 s), **3D zátěž GPU jiné aplikace** (`resourceGpuPercent`, 60 %, 1–100), **Celková zátěž CPU** (`resourceCpuPercent`, 85 %, 1–100) a **Minimální volná VRAM** (`resourceMinFreeVramMiB`, 768 MiB, 0–65536). Hodnoty se ukládají do `values` v `.local/config.json` a použijí při příští kontrole bez restartu. Pro méně časté spouštění zvyš dobu čekání a prahy CPU/GPU, případně sniž rezervu VRAM; nula vypne pouze spouštění nedostatkem volné VRAM. Čekání platí i pro nízkou VRAM, ale ne pro zadané hry a selhání přidělení paměti. Změna prahů neruší čekání na ukončení již rozpoznané GPU aplikace.

Interval kontrol a ignorované procesy zůstávají v pokročilé sekci `resourceMonitor`; jejich změna vyžaduje restart serveru. Stávající osobní prahy a doba klidu v této sekci zůstávají výchozími hodnotami, dokud je nepřepíšeš v nastavení. Doba klidu je nastavitelná za běhu i během čekání na obnovení; kratší hodnota může způsobit častější uvolňování a načítání modelů při kolísající zátěži. Po aktualizaci kódu restartuj server a obnov stránku.

Diagnostika úsporného režimu se automaticky ukládá do `logs/resource-saving.jsonl`, po jednom JSON záznamu na řádek. Každý záznam obsahuje místní čas s časovým posunem, PID serveru a identifikátor jeho běhu. `saving_started` označuje zapnutí úspory, `resources_released` skutečné dokončení uvolnění prostředků a `saving_ended` úspěšné povolení jejich obnovení, včetně délky úspory a doby klidu. Záznam obsahuje důvod (`application`, `cpu`, `game`, `gpu`, `manual`, `memory` nebo `monitor`), naměřené hodnoty, aktuální prahy a názvy/PID souvisejících rozpoznaných her a GPU aplikací. Nedostatek volné VRAM se od selhání alokace odlišuje pomocí `source` a události `allocation_failure`. Log eviduje také změny důvodu a režimu, chyby měření a jejich odeznění; běžné kontroly každé tři sekundy jej nezaplňují. `monitor_started` a `monitor_stopped` rozlišují spuštění a řádné ukončení monitoru; ukončení během úspory není vydáváno za obnovení hlasu. Při pádu procesu může závěrečný záznam chybět. Soubor přežije refresh i restart serveru, při velikosti přibližně 1 MiB se otočí a zachovají se tři starší soubory s příponami `.1` až `.3`. Text rozhovoru ani zvuk se do tohoto logu neukládají. Logování začne po restartu aktualizovaného serveru.

## Soukromí a nastavení

Při prvním spuštění po zavedení této funkce se otevře [Ochrana soukromí a online služby](privacy.cs.md). Dokud uživatel neuloží volbu, online AI neposílá data. Místní režim je určený i pro děti; online režim vyžaduje potvrzení dospělé osoby a nesmí odesílat osobní údaje dětí. Zvolený dětský věkový profil online režim zablokuje. Automatické požadavky ChatGPT vyžadují zvláštní souhlas. Volbu lze kdykoliv změnit v Nápovědě; při vypnutí se uložená nastavení poskytovatelů a historie zachovají.

Vybraný poskytovatel dostává text otázky a dostupný kontext podle nastavení. Kontext může
obsahovat historii, souhrn, obsah paměti, profil, přílohy a data zapnutých nástrojů. ChatGPT tato
data zpracovává u OpenAI, místní modely Ollamy na počítači a cloudové modely ve službě Ollama Cloud.

Mikrofon: Web Audio AudioWorklet → mono PCM WAV 16 kHz. Nahrávka žije v paměti prohlížeče a během přepisu také lokálního Python serveru.
Do souboru se zvuk nebo výsledky přepisů zapíšou jen při ručním Uložit WAV / JSON. Výsledky porovnání se po obnovení stránky ztratí.
Na serveru je poslední přepis v paměti; další přepis nahradí předchozí výsledek. Rozhovory a metadata příloh se ukládají do SQLite, obsah příloh do `.local/files/`.
Potlačení šumu, automatické zesílení a rušení ozvěny v prohlížeči jsou pro základní měření vyžádány vypnuté; headset nebo jeho ovladač mohou mít vlastní zpracování.
Hlasový režim vyžaduje rušení ozvěny a potlačení šumu zapnuté, automatické zesílení vypnuté. Skutečná podpora závisí na prohlížeči a zařízení.
Rozpoznávání používá nastavený jazyk STT nebo automatickou detekci. Výchozí šířka svazku je 5 a výchozí teplota je 0. Modely se střídají v paměti.

## Přenos změn mezi rozhraním a serverem

Změny chatu a přihlášení sdílejí HTTP long polling: server čeká na změnu nejvýše 25 sekund. Při vypršení čekání neposílá nezměněnou historii chatu. Události připomínek používají samostatný long polling se stejnou délkou čekání a obsahují aktuální seznam připomínek. Po výpadku spojení se pokus opakuje za pět sekund; nepotvrzené splatné připomínky zůstávají dostupné pro další pokusy o přehrání. WebSockety nejsou potřeba.
