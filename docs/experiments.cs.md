# Experimenty s modely a hlasy

[Přehled dokumentace](../README.cs.md)

## Experiment: místní LLM pro hlášky a rozhovor

Následují původní výsledky samostatné diagnostiky z 21. listopadu 2026.
Aktuální integraci Ollamy v aplikaci popisuje [Výběr poskytovatele a modelu](model-providers.cs.md#výběr-poskytovatele-a-modelu).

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

Použité varianty v katalogu Ollamy jsou [Gemma 3 4B](https://ollama.com/library/gemma3:4b),
[Gemma 4 12B](https://ollama.com/library/gemma4:12b), [Llama 3 8B](https://ollama.com/library/llama3:8b)
a [Qwen3.5 4B](https://ollama.com/library/qwen3.5:4b).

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

## Zakonzervovaný experiment: obousměrné propojení s ChatGPT

Experiment uzavřen 17. listopadu 2026: uživatel potvrdil obousměrný rozhovor, místní hlas,
zachování kontextu, tanec při rozhovoru i použití Google Kalendáře připojeného pouze v ChatGPT.
Pro běžné používání se tato varianta nezavádí kvůli složitému prvotnímu nastavení a nutnosti
otevírat a aktivovat panel pluginu v příslušném rozhovoru. Prototyp a testy zůstávají zachované,
další rozvoj je odložený. Výsledky a reprodukční postup obsahuje [protokol experimentu](chatgpt-bridge-probe.cs.md).

Běžnou Miku spouštěj přes `start.cmd` nebo `.\.venv\Scripts\python.exe -m mika.server --open`.
Používá dosavadní vlastní dotazy přes ChatGPT API se stávajícím přihlášením; plugin ani tunel nepotřebuje.
Experiment se zpřístupní pouze při výslovném použití `--chatgpt-bridge-probe`.
Občasné sdílení informací lze řešit ručním vložením zkontrolovaného přehledu z ChatGPT do paměti Miky.
V této variantě se automatická synchronizace ani převzetí historie neplánují.

## Samostatné poslechové experimenty a diagnostika

Níže je archiv samostatných experimentů. Běžné nastavení hlasových projevů převod CosyVoice nespouští.

Samostatné poslechové pokusy a jejich hodnocení jsou v `test-output/vocal-reactions/` a `data/vocal-reaction-evaluations.json`. Smích Narelle se silnější lokální opravou a opravené „aaah“ byly poslechově přijaté; u Jirkova problémového smíchu je náhrada B pouze předběžně lepší. Ruční úprava jednoho zvuku není obecnou opravou celé knihovny. Dech byl z dalšího experimentování vyřazen.

`setup_cosyvoice.cmd` připraví oddělený Python 3.11 a [CosyVoice 2](https://huggingface.co/FunAudioLLM/CosyVoice2-0.5B) v `.local/cosyvoice/`
a model v `models/cosyvoice2-0.5b/`. Hlavní prostředí Miky se nemění. Vybrané váhy potřebují
přibližně 4,1 GB; další místo zabere Python, [PyTorch](https://pytorch.org/), závislosti a instalační mezipaměť.
Zdrojový kód i váhy mají připnuté revize. [CosyVoice](https://github.com/QwenAudio/CosyVoice) používá licenci
[Apache 2.0](https://github.com/QwenAudio/CosyVoice/blob/main/LICENSE); pro referenci platí i podmínky hlasu TTS.

Pro porovnávání a reprodukci pokusů jsou k dispozici následující pomocné skripty. Obsah vybírají datové specifikace; některé vyžadují stažené originály a výstupy předchozích kol, které nejsou součástí čisté instalace.

| Nástroj | Použití |
| --- | --- |
| `scripts/downloaded_vocal_reaction_lab.py` | Převod stažených předloh do více hlasů; `--spec` vybírá datový experiment, `--directory` nový výstupní adresář. |
| `scripts/repair_vocal_transients.py` | Lokální zeslabení nebo náhrada vybraného úseku podle `--spec`, včetně celých WAVů a krátkých srovnávacích výřezů. Jde o ruční pokusy, ne automatickou opravu aplikace. |
| `scripts/vocal_reaction_variants.py` | Časové obměny existujícího zvuku podle datové specifikace; vyžaduje [FFmpeg](https://ffmpeg.org/). |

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

## Samostatný poslechový test XTTS-v2 na NVIDIA GPU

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
