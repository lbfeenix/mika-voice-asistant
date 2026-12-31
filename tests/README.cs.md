# Testy

[English](README.md) | **Čeština**

Testy jsou oddělené od aplikačních souborů. Příkazy níže spouštěj z hlavního adresáře projektu.

Python (v připraveném virtuálním prostředí):

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -t . -v
```

JavaScript:

```powershell
npm run test:js
```

Případně přímo `node tests/run-js.cjs`. Tento spouštěč nastaví pracovní adresář projektu i při spuštění odjinud.
JavaScriptové testy potřebují vývojové závislosti z `npm ci`.

Pro [Android](../docs/mobile.cs.md#sestavení-testovacího-apk-ve-windows) připrav prostředky avatara
a spusť `.\mobile\gradlew.bat -p mobile :app:testDebugUnitTest`. Test párování v `androidTest`
vyžaduje zařízení nebo emulátor s přístupem k testovacímu serveru na `127.0.0.1` a argument
`testQr` s jednorázovými párovacími údaji ve formátu Base64 URL. Bez argumentu se test přeskočí.

Pro uložení výstupu testů nejprve vytvoř adresář `logs/` a přesměruj do něj oba výstupní proudy:

```powershell
New-Item -ItemType Directory -Force logs | Out-Null
.\.venv\Scripts\python.exe -m unittest discover -s tests -t . -v > logs/python-tests.log 2>&1
npm run test:js > logs/javascript-tests.log 2>&1
```

Git adresář `logs/` ignoruje. Ostatní výstupy, například WAV soubory a JSON protokoly, ukládej do `test-output/`.

Jednotlivé testy:

```powershell
.\.venv\Scripts\python.exe -m unittest tests.test_backend -v
node tests/test_settings_view.cjs
node tests/test_avatar_pose.mjs
```

Testy používají syntetické odpovědi a dočasné úložiště; nepřihlašují uživatele a neposílají požadavky do OpenAI.
Testy přihlášení ověřují Windows DPAPI pod aktuálním uživatelem a mohou vyžadovat oprávnění prostředí k jeho použití.
Také testy přihlašovacích údajů Home Assistantu používají DPAPI. Pokud sandbox blokuje šifrování,
zopakujte testy mimo něj pod stejným uživatelem Windows; kvůli průchodu testů nevypínejte šifrování.

`test_optional_stt.py`, `test_components.py`, `test_components_http.py` a `test_components.cjs`
ověřují oddělené rozpoznávání, provoz bez volitelných hlasových enginů, stav instalace komponent,
opakování, ochranu před souběžnými operacemi, autorizaci HTTP a zachování modelů a uživatelských zvuků.
Instalační operace jsou simulované; úplné čisté instalace zůstávají samostatným úkolem ověření.

`test_quest.py`, `test_quest_service.py` a `test_quest_relay.py` ověřují párování, obnovení
spojení, oprávnění k přenosu zvuku a předávání reakcí. `test_media_worker.py` kontroluje sdílení
zvukového vstupu a obnovu procesu. `node tests/test_quest.mjs` ověřuje mimo jiné ovládání rukama
a ovladači, přehrávání zvuku, hlasové otázky a tanec. Testy používají simulovaný headset.
[Ovládání v MR](../docs/avatar.cs.md#ovládání-v-mr).

`test_camera_presence.py`, `test_camera_presence.mjs` a `test_camera_photo.mjs` ověřují nastavení
kamery, potvrzené změny přítomnosti, nedostupný obraz, sdílené streamy, náhled fotografie,
přílohy a místní povely. Tyto testy nepřistupují ke skutečné kameře.
`test_avatar_ground.mjs`, `test_avatar_ground_ui.mjs` a `test_ground_library.py` ověřují vestavěné
a nahrané podstavce, umístění, nastavení, validaci GLB, mazání a obnovení ze zálohy.
`test_library_order.mjs` ověřuje řazení přeložených knihoven a seskupení vestavěných a vlastních položek.

`test_bridge_probe.py` a `test_bridge_probe.cjs` pokrývají archivovaný, volitelný most do ChatGPT:
zjišťování nástrojů MCP, párování odpovědí, přímou promluvu, zrušení, vypršení, kontrolu původu a tokenu,
oddělení běžného režimu a simulované předávání panelem. Nepotřebují živý tunel ani účet ChatGPT.
Živé výsledky a omezení popisuje [protokol experimentu](../docs/chatgpt-bridge-probe.cs.md).

Testy směrování hlasu a naslouchání ověřují oslovené otázky bez pozdravu, neoslovené navazující otázky
ve výslovně otevřeném rozhovoru, ukončovací fráze, pozastavené časové limity nečinnosti a spuštění
bez automatického otevření rozhovoru. Testy konfigurace ověřují odstranění zastaralé volby spuštění.
Testy mikrofonu ověřují dostupnost zařízení a statické dvoubarevné stavy indikátoru. Testy nahrávání,
hudebního rozhraní a paměti ověřují odložení diagnostik a obnovu při otevření Nastavení za pokračujícího zpracování.

`test_recording_diagnostics.cjs` ověřuje sjednocený postup v Nastavení se syntetickým zvukem: ruční nahrávání, uvolnění mikrofonu (včetně Zastavit vše), dostupnost přehrání/stažení WAV, opakovaný přepis stejného WAV s různými nastaveními, slovní chybovost a export JSON. `test_settings_view.cjs` také ověřuje zařazení všech diagnostik do správných sekcí dialogů a odstranění skryté Laboratoře.

`test_config_defaults.py` a `test_config_defaults.cjs` ověřují upravitelné distribuční defaulty, inicializaci bez kopírování defaultů, přednost uložených hodnot (včetně prázdného textu, false a nuly), vnořené jazykové profily, volby konkrétního prohlížeče, defaulty animací a neplatný či chybějící soubor defaultů.

Jazyky ověřují `tests/test_i18n.mjs` (rozhraní, jazykové profily, povely a ochrana
uživatelského obsahu) a `tests/test_languages.py` (uložení, STT, kontext LLM a TTS).
Fronta hlasu zahrnuje také přepnutí českých/anglických hlasů a ukázky.

Nativní zachytávání hudby: `python -m unittest tests.test_music_capture`, `node tests/test_music_native.mjs`
a `node tests/test_music_ui.mjs`. Používají syntetická zařízení/snímky; nezachytávají živý zvuk počítače.
Testy rozhraní pokrývají i přepínač v hlavičce rozhovoru, nastavení bez diagnostiky, viditelné chyby zachytávání, zrušení výběru zdroje a Zastavit vše.
`node tests/test_music_conversation_runtime.mjs` ověřuje skutečné rozložení rozhovoru, hudební panel a animační smyčku
na dodané kostře: nepotvrzený zvuk v mikrofonu musí umožnit tanec, zatímco oslovené povely,
generování/příprava/přehrávání odpovědi a ruční nahrávání mají přednost a po skončení pohyb zase uvolní.
Stejný integrační test načítá i VRMA klip s BPM, ověřuje začátek na následujícím beatu, rychlost podle tempa,
poloviční rytmus, přerušení odpovědí a zachování ručně spuštěných klipů.
`node tests/test_music_animations.mjs` ověřuje vhodnost BPM, společné intervaly nečinnosti/opakování, alternativy,
podmínky tempa/životního cyklu a zrušení čekajících načítání. Testy knihovny pokrývají validaci BPM, restart a zálohu;
testy VRMA/editoru ověřují časování podle rychlosti a jediný taneční checkbox vedle BPM pouze u nahraných klipů.
`node tests/test_avatar_animation_autosave.mjs` ověřuje odklad při psaní, okamžité změny, zachované rozbalení/fokus/kurzor,
slučované postupné zápisy, souběh systémových pravidel, neplatné formuláře, opakování zápisu, jazykové varianty, opuštění stránky a mazání.

`node tests/test_music_preferences.mjs` ověřuje uložené hudební volby po obnovení stránky, rozdělení mezi server a prohlížeč,
obnovení poskytovatelů/výstupů po asynchronním načtení, chybějící zařízení, neplatné/nedostupné úložiště, uložené zastavení tance a žádné automatické zachytávání.
Hudební testy ověřují i hranice společné tolerance BPM (0–50 %), uložení mezi pohledy, neplatné/prázdné hodnoty a vyřazení nevyhovujícího klipu za běhu.
`node tests/test_music_timing.mjs` ověřuje nastavitelné podržení/zeslabování a vypršení, živé změny, podržení během tichých přestávek a skutečný náběh/zastavení pohybu.
Testy nastavení/backendu pokrývají uložení desetinného časování, validaci a předání avatarovi. Testy VRMA a rozhovoru ověřují nastavitelné zastavení klipů bez zdržení přednostních akcí.

Kvalita pohybu podle hudby: `node tests/test_music_motion_quality.mjs` ověřuje plynulou spodní polohu podřepu,
rozsah podle důvěry, konzistenci při různých FPS a všechny čtyři intenzity bez živého zvuku.

`node tests/test_music_tempo_memory.mjs` ověřuje zapamatované tempo při částečném/úplném poklesu důvěry,
časování podržení/zeslabování, zpomalení po podržení, reset po zastavení vstupu a souměrnost základních párových pohybů těla, paží a podřepů.

`node tests/test_music_tempo.mjs` ověřuje stabilní BPM při vynechaných/přidaných úderech a časových odchylkách vstupu;
testy kvality pohybu navíc vyžadují rychlý, ale plynulý náběh při čerstvém beatu s vysokou důvěrou.

`node tests/test_music_real_excerpt.mjs` přehrává odvozené obálky nástupů ve třech pásmech ze skladby
[Alok – Love Again](https://www.youtube.com/watch?v=m9qSjxDefus), čas nahrávky 0:40–1:07, včetně hlášené chyby v 0:55.
Testovací data neobsahují audio; očekávaný pulz je přibližně 128 BPM oproti reprodukovaným 192 BPM.
Testy tempa ověřují i soupeřící rytmy basů/výšek a skutečné pulzy 60–200 BPM. Nativní testy pokrývají
pořadí dávek nepřečtených snímků, pořadové ukazatele, jejich neplatné hodnoty a přetečení omezené fronty.

`node tests/test_music_dance_rhythm.mjs` porovnává styly na každý beat a každý druhý beat, zdrojové BPM,
přepínání za běhu, rozsah podřepu a levopravou souměrnost při třech FPS. Testy kostry ověřují oba styly při nejvyšší intenzitě.

`python -m unittest tests.test_conversation_memory tests.test_backend` ověřuje výslovné ukládání do paměti, atomické potvrzení, zdroje, úpravy a mazání, restart a obnovu ze zálohy, výběr kontextu a nezávislé vypínání. Ověřuje také přírůstkové souhrny pouze dokončených výměn, zpracování dlouhých zpráv beze ztrát, ruční přegenerování, přerušení a zachování předchozí verze při chybě. `node tests/test_conversation_memory.cjs` ověřuje ovládání přehledu, zachování konceptu při chybě a bezpečné vykreslení obsahu. Testy nevolají skutečný model; kvalita souhrnů a hlasový povel se skutečným STT vyžadují uživatelské ověření.

Testy `test_emoji_mappings.cjs`, `test_emoji_editor.cjs`, `test_emoji_playback.cjs` a `test_emoji_config.py` pokrývají upravitelná přiřazení smajlíků, varianty emoji, editor, prázdné přepsání konfigurace, časování a přednost probíhajících animací.

`python -m unittest tests.test_local_tools tests.test_backend tests.test_event_reactions` ověřuje nabídku a validaci modelových místních povelů v běžném požadavku, skutečné identifikátory, přesné a významové zapomenutí, transakční potvrzení, jednorázové převzetí akce stránkou, zamítnutí a přerušení. Test transportu používá skutečný SSE parser se simulovaným modelem a ověřuje streamování finálního textu bez předřazené klasifikace. `node tests/test_chat_frontend.cjs` ověřuje předání akce stránce bez dvojího provedení či předčítání.

`test_resource_saving.py`, `test_recognition_backend.py`, `test_resources_frontend.cjs` a
`test_avatar_render_resources.mjs` ověřují povolování operací v úsporném režimu, ukončení pracovních
procesů, prahy monitorování, prodlevu obnovení, předání připomínek Windows a uvolnění/obnovu grafiky.
`test_avatar_render_loop.mjs` a `test_avatar_hidden_reactions.mjs` ověřují skryté zobrazení a časování reakcí.
`test_notifications.py` a `test_notifications.cjs` ověřují trvalou historii připomínek, stránkování,
počty nepřečtených položek, výslovné označení přečtení, opakování a mazání nezávisle na potvrzení doručení.
Ověřují také jednorázový převod původních souborů, návrat transakce při chybě, vazby na zdrojové připomínky
a obnovu připomínek i historie včetně stavu přečtení ze společné zálohy.
`test_tts_notation.py`, `test_xtts_text.py` a testy řeči ověřují znaménka čísel, jednotky, rovnice,
české řadové rozsahy, průběžné dělení textu a ticho při přehrávání. Kontroly používají syntetické
vstupy; skutečné bannery Windows, zátěž GPU a zvukový výstup vyžadují ověření na cílovém počítači.

Další taneční testy: `test_music_choreography.mjs`, `test_music_dance_details.mjs` a
`test_music_dance_phrases.mjs` pokrývají motivy, opřené špičky, zvedání pat, dvojité akcenty ramen,
přizpůsobování energii a prázdné katalogy. `test_music_dance_expression.mjs`, `test_music_dance_mood.mjs`,
`test_music_dance_style.mjs` a `test_music_dance_phrasing.mjs` pokrývají asymetrii paží, nezávislé
výdrže pohledu a časování mimiky, změny stylu po minimální době a pauze, odpovědi protější stranou,
jednodobé výdrže horní části těla a přednostní přerušení. `test_music_continuous_tempo.mjs`
ověřuje odhad tempa bez nástupů; `test_music_break_timing.mjs` a `test_music_tempo_slowdown.mjs`
ověřují podržení při tichých přestávkách, plynulé zpomalování a návrat rytmu.
`test_music_sampling_resume.mjs` a testy hudebního rozhraní pokrývají výpadky vzorkování a
pokračování zachytávání při skrytí stránky.

`test_avatar_motion_tempo.mjs`, `test_avatar_motion_windows.mjs` a
`test_avatar_motion_tempo_ui.mjs` pokrývají místní návrhy BPM z pohybu, nejednoznačný/nepravidelný
pohyb, odvozené regresní parametry, výslovné použití návrhu a uložení editoru. Komprimovaná
fixture obsahuje odvozené pohybové parametry místo původních animačních souborů; návrhy
nepotvrzují tempo původní hudby.

`test_companion_states.py` a `test_companion_states.mjs` pokrývají validaci, uložení, odkazy na
události, nahrazení/ukončení stavu, vlastnictví animací na pozadí a změny editoru.
`test_microphone_devices.cjs` ověřuje žádosti o oprávnění, názvy zařízení, výběr a uvolnění
dočasného vstupu; `test_voice_readiness.cjs` a testy backendu pokrývají stav přípravy a upozornění.
Testy kamery/backendu také pokrývají jednorázový převod kamerových příkazů do reakcí na události,
včetně vlastních a explicitně prázdných seznamů, zachování ostatního nastavení a restartu.
Tyto kontroly nepotvrzují skutečný mikrofon, kameru, kvalitu modelů ani vizuální kvalitu tance.

`test_desktop.cjs` a `test_desktop_window.cjs` pokrývají konfiguraci desktopu, důvěryhodné IPC,
oprávnění, hranice okna, všechny směry změny velikosti a přepínání režimů bez obnovení stránky.
`node scripts/check_desktop_media.cjs` samostatně ověřuje syntetické vstupy mikrofonu/kamery
v nainstalovaném Electronu; fyzická zařízení pro záznam neotevírá.
`test_media_preferences.cjs` pokrývá sdílený výběr mikrofonu/kamery, převod původní volby mikrofonu,
párování změněných ID zařízení podle jedinečného názvu a zachování nedostupných voleb.

`test_recognition_diagnostics.py`, `test_recognition_reference.py`,
`test_recognition_reference_store.py` a testy naslouchání pokrývají omezenou retenci diagnostiky,
zachování přesného WAV, hlášení směrování, časové značky pouze cílových slov, trvalé reference,
poškozená data a autorizaci místního HTTP. Modely a výsledky přepisu jsou simulované.
`test_state_transitions.mjs` a testy stavů pokrývají vstupní/průběžné/výstupní přehrávání, přerušení,
náhradní přechody a distribuční katalogy s explicitně prázdným uživatelským seznamem.
`test_avatar_pose_maker.mjs` a `test_avatar_vroid_pose.mjs` pokrývají převod textových póz,
přehrávání jediného snímku, osy VRM 0/1 a přibližné předvolby rukou na přibaleném avatarovi.

`test_message_format.py` a `test_message_templates.cjs` ověřují ICU proměnné, rodové větve, citování závorek a použití šablon v povelech i odpovědích. `test_gender_migration.py` ověřuje zachování mužských a ženských tvarů, prázdných hodnot, záloh a obnovy. `test_message_translation.py` a `test_chatgpt_structured.py` pokrývají strukturované odpovědi, dávky, opakování, navázání po chybě, opravy kolizí, souběžné úpravy a obnovu bez skutečných požadavků na ChatGPT. Rozsáhlý test 1005 replik má samostatný limit 60 sekund kvůli zápisům průběžných dávek.

`test_conversation_vocals.cjs` a `test_vocal_group_settings.cjs` ověřují hlasové vyplnění čekání, posluchačské reakce, přednost odpovědí a varování, režimy zvukového výstupu, rušení načítání a zachování nahrávky i prázdných výběrů skupin. Testy backendu a fotoaparátu zahrnují modelové definice událostí, dostupnost skriptů a fotografii ponechanou v další rozepsané zprávě. `test_local_llm_probe.py` ověřuje izolovanou diagnostiku se simulovanou Ollamou, bez stahování či načítání skutečných modelů.

Ověření 22. listopadu 2026: prošlo všech 130 JavaScriptových testovacích souborů, `npm run format:check` i `npm run build:avatar`. Závěrečný úplný běh mimo sandbox dokončil 559 Pythonových testů: 558 prošlo, u HTTP testu `test_http_round_trip_and_standalone_guard` Windows přerušil spojení chybou 10053. Jeho samostatné opakování prošlo; úplný běh proto není označený jako bezchybný. Předchozí cílený běh 51 testů fotoaparátu, přihlášení, podstavců a Home Assistantu rovněž prošel. Původní selhání zastaralých očekávání událostí fotoaparátu a krátkého limitu rozsáhlého překladového testu jsou opravená; v závěrečném běhu tyto testy prošly. Logy: `logs/python-tests-final-20261122.log`, `logs/bridge-recheck-20261122.log`, `logs/python-platform-recheck-20261122.log`, `logs/javascript-tests-20261122.log`, `logs/format-check-final-20261122.log` a `logs/build-avatar-20261122.log`. Počáteční sandboxový běh narazil také na Windows DPAPI; šifrování zůstalo zapnuté a související testy mimo sandbox prošly.

Testy denního přehledu ověřují výběr podle aktuálního jazyka, částečný výpadek zdrojů, vyžádání úkolů mimo přehled a automatické čtení po připravení hlasu a rozpoznávání. Testy kalendáře ověřují také připomínky úkolů a zobrazení nedokončených úkolů v levém panelu a Nastavení.
