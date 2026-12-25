# Syntéza řeči a knihovna hlasů

[Přehled dokumentace](../README.cs.md)

## Hlas odpovědi

Mika při čtení používá aktuálně vybraný hlas a rychlost. Pokud pro ně má uložený
zvuk odpovědi, přehraje ho rovnou. [Opakování odpovědí](#opakování-odpovědí) funguje
i u odpovědí rozdělených na více úseků.

**Hlasitost rozhovoru** v sekci Hlas odpovědi (TTS) ovládá odpovědi, opakované čtení i ukázky hlasu (výchozí 100 %).
**Hlasitost průpovídek** v sekci Spontánní průpovídky platí automaticky pro průpovídky i jejich náhledy (výchozí 50 %).
**Hlasitost hlasových reakcí** v sekci Hlasové projevy platí pro zvukové i textové reakce na události (výchozí 65 %).
Všechny tři hodnoty se ukládají na serveru, fungují i během přehrávání a mají rozsah 0–100 %; nula ztlumí zvuk. Systémovou hlasitost nemění.

Pod rozhovorem je **Hlas odpovědi**. V nastavení vyber **Syntéza řeči** a potom hlas vybraného modulu.
[Piper](https://github.com/OHF-Voice/piper1-gpl) používá CPU, volitelné [XTTS-v2](https://huggingface.co/coqui/XTTS-v2) kartu NVIDIA a volitelné [ElevenLabs](https://elevenlabs.io/) a [Gemini TTS](https://ai.google.dev/gemini-api/docs/speech-generation) připojení k internetu.
Pro každý jazyk komunikace se pamatuje zvolený modul i poslední hlas jednotlivých modulů.

### ElevenLabs pro přepis a syntézu

- V **Nastavení → Integrace → ElevenLabs** ulož klíč API. Mika ho šifruje pomocí Windows DPAPI. Alternativně může
  server načíst `ELEVENLABS_API_KEY` z prostředí. Klíč potřebuje oprávnění podle používaných funkcí.
  Pro přepis povol Speech to Text, pro syntézu Text to Speech, pro seznam hlasů Voices → Read
  a pro stav kreditů User → Read.
- V **Přepis řeči na text (STT)** vyber **ElevenLabs - online**. Scribe v3 přepisuje jednotlivé WAV úseky
  ručně i při automatickém naslouchání. Při naslouchání se odesílají i úseky zachycené před
  rozpoznáním oslovení. Rozdělení podle pauz a směrování povelů zůstává místní. Silero VAD,
  přísnost přepisu, referenční nahrávky a nastavení dekodéru patří k místnímu Whisperu.
- V **Hlas odpovědi (TTS)** vyber **ElevenLabs - online** a hlas ze seznamu dostupného přes API.
  Model syntézy lze zvolit nezávisle na hlasu. Výchozí Flash v2.5 je rychlá varianta za 0,5 kreditu
  za znak přes API. Nabídka uvádí základní sazbu každého modelu. Rychlost řeči lze nastavit u
  Flash v2.5 a Multilingual v2. Výchozí hlasy jsou v nabídce, dokud je ElevenLabs poskytuje.
  Hlasy Infinity lze přidat do **My Voices** v ElevenLabs a poté použít **Načíst znovu hlasy ElevenLabs**
  v Mice. Pro jejich syntézu přes API je potřeba placený tarif. Nabídka vynechává hlasy s vlastní
  sazbou (Custom rates) nebo živým moderováním
  (Live moderation). Přidané hlasy z Voice Library jsou na Free vidět jako nedostupné. Mika skryje
  kopie výslovně neuložené v My Voices a hlasy po datu vyřazení určeném službou. Po přechodu
  na placený tarif otevři sekci ElevenLabs v Integracích, aby Mika aktualizovala tarif a výběr hlasů.
  Automatická příprava
  uložených hlasových reakcí používá místní hlas.
- V otevřené sekci ElevenLabs v Integracích se načítá zůstatek podle předplatného a kontrolují se
  oprávnění klíče, také po jeho uložení. Kontrola nepředčítá text ani neposílá nahrávku.
  Zobrazuje se i datum a čas příští obnovy podle měsíčního cyklu vráceného službou.
- Volba **Sledovat kredity ElevenLabs** je standardně vypnutá. Po zapnutí Mika přibližně každou
  minutu čte stav kreditů a upozorní pod 20 %, pod 10 % a při 0 %. Každou hranici zaznamená jednou
  za období, i po restartu. Oznámení ukládá do historie a v otevřeném rozhraní ho přečte standardní
  reakcí. Při zvoleném online hlasu použije pro toto varování místní Piper, aby se dalo přehrát i
  po vyčerpání kreditů. Text lze upravit v sekci ElevenLabs nebo v editoru událostí.
  Když se služba odpojí nebo dojdou kredity, přepni v nastavení zpět na Piper, XTTS nebo Whisper.

### Gemini TTS

Gemini je dočasně deaktivované z právních důvodů. Volba modulu zůstává viditelná, ale nelze ji zvolit; původní uložené klíče a hlasy se zachovávají. Pokud byl Gemini dříve vybrán, zvol jiný modul. Následující popis zachovává postup pro případné pozdější zapnutí.

- V **Nastavení → Integrace → Gemini** ulož API klíč projektu s vypnutou fakturací z [Google AI Studio](https://aistudio.google.com/apikey)
  a potvrď bezplatný režim. V **Nastavení → Hlas odpovědi (TTS)** vyber **Gemini TTS - online**. Mika klíč ukládá
  šifrovaně pomocí Windows DPAPI. Fakturační stav projektu nelze z klíče ověřit, proto ho musí uživatel udržovat vypnutý.
- V **Hlasu odpovědi (TTS)** vyber samostatně model Gemini 2.5 Flash TTS (Preview), 3.1 Flash TTS (Preview),
  3.8 Flash TTS (výrazný projev) nebo 3.8 Flash-Lite TTS (rychlost). 2.5 Pro TTS vyžaduje placený tarif a je nevolitelný.
  Google plánuje vypnutí obou modelů 2.5 TTS na 18. prosince 2026. Model se ukládá společně s nastavením TTS
  a v nabídce zůstane 30 vestavěných mluvčích pro češtinu i angličtinu.
  Při přepnutí modelu se zachová zvolený mluvčí; výběr hlasu se pamatuje v jazykovém profilu. Ukázky, odpovědi a průpovídky používají společné přehrávání WAV.
  Rychlost je instrukcí pro model, skutečné tempo se může lišit. Samostatný stream zvuku zatím není implementován.
- Bezplatný limit závisí na projektu a lze ho zkontrolovat v [Google AI Studio](https://aistudio.google.com/rate-limit).
  Při překročení limitu se zobrazí chyba; místní hlas lze vybrat ručně. Text se odesílá Googlu, který může data
  z bezplatného API využít ke zlepšování produktů. Pro uživatele v EHP, Švýcarsku a Spojeném království platí pravidla zpracování dat placených služeb i pro bezplatné kvóty. Uživatel používá vlastní klíč a musí dodržovat [podmínky Gemini API](https://ai.google.dev/gemini-api/terms), včetně věkových, účelových a regionálních omezení. Pravidla pro zpřístupnění klientské aplikace dalším uživatelům a pravidla zpracování dat jsou samostatná. Vlastní hlasy navržené přes Google AI Studio zatím v Mice vybírat nelze.

### Přehrávání a předčítání

Piper a XTTS běží místně bez čerpání kreditů za syntézu. Piper nepotřebuje VRAM.
Standardní instalace stahuje ženské hlasy **Kasandra** (čeština, medium) a **Amy** (angličtina, medium) do `models/piper`. Jsou výchozími hlasy příslušných jazyků; uložený vlastní výběr zůstává zachovaný.

1. Restartuj server po aktualizaci a obnov stránku Ctrl+F5.
2. Vyber hlas a klikni **Poslechnout ukázku**. Porovnej oba hlasy a případně uprav rychlost (0,5×, 0,7×, 0,85×, 1×, 1,15×, 1,3× nebo 1,5×).
3. Po odpovědi modelu klikni **Přečíst poslední odpověď**.
4. Volitelně zapni **Automaticky číst nové odpovědi odeslané z této karty**.
   S výchozí volbou **Začít číst průběžně po větách** se čtení spustí už po první dokončené větě a přípravě jejího zvuku.
   Bez této volby se čeká na celou odpověď, která se stále dělí na textové úseky.
   Volba **Počkat na celou odpověď a nerozdělovat text** (výchozí vypnuto) má přednost před oběma přepínači
   dělení a zablokuje je bez změny uložených hodnot. Automatické i ruční čtení celé odpovědi pak používá jeden
   požadavek na TTS. To šetří zejména denní kvótu Gemini. Nadále platí délkový limit zvoleného modulu.
   Historie po obnovení stránky se automaticky nepřehrává.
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

V **Nastavení → Hlas odpovědi → XTTS** jsou položky **Ana Florence**, **Barbora MacLean** a další
vestavěné hlasy. Stejných 58 mluvčích je k dispozici pro češtinu i angličtinu.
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
Model i jeho výstupy zůstávají pod [nekomerční licencí CPML](experiments.cs.md#samostatný-poslechový-test-xtts-v2-na-nvidia-gpu).

Kontroly: `.venv\Scripts\python.exe -m unittest tests.test_xtts_backend tests.test_xtts_worker tests.test_xtts_text tests.test_speech tests.test_config_defaults -q`,
`node tests/test_speech_queue.cjs` a `node tests/test_i18n.mjs`.
Skutečný test GPU a HTTP: `.venv\Scripts\python.exe scripts/check_xtts_app.py`.
Ověří dostupné hlasy, dvě české syntézy, zachování stejného procesu při změně mluvčího a jeho ukončení po návratu na Piper;
WAV a výsledky ukládá pouze do `test-output/xtts-app-check/`. Uživatelské nastavení nemění.
Ověřeno 8. listopadu 2026 na RTX 3070: první načtení 30,5 s, přepnutí mluvčího bez opětovného načtení.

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

### Další hlasy Piper

Další hlasy včetně `en_US-lessac-medium` lze stáhnout přes knihovnu hlasů z oficiálního repozitáře
[Piper voices](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/lessac/medium).
Podmínky zdrojových hlasových dat uvádí
[model card hlasu Lessac](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/lessac/medium/MODEL_CARD).
Zvuk se ukládá odděleně od historie rozhovoru.

## Opakování odpovědí

Při opakování hlasovým příkazem nebo tlačítkem u zprávy Mika přehraje poslední přečtenou
odpověď z paměti stránky, i když má více vět. Při shodě textu a nastavení řeči použije
všechny hotové úseky a vytvoří jen chybějící. Průpovídky ani reakce na příkazy záznam
nepřepíšou. Přečtením jiné odpovědi se záznam nahradí a obnovením stránky se uvolní.

Odpovědi s **nejvýše pěti slovy** se navíc ukládají do sdílené místní
[mezipaměti zvuku](voice-reactions.cs.md) a lze je využít i po restartu. Limit platí pro celou
odpověď včetně všech vět. Při průběžném čtení se úvodní úseky uloží na disk až po potvrzení
délky celé odpovědi. V indexu je čitelný i text krátkých odpovědí.
