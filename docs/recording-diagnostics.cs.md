# Diagnostika nahrávání a měření odezvy

[Přehled dokumentace](../README.cs.md)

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
