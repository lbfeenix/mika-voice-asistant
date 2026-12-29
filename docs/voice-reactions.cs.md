# Reakce na události a průpovídky

[Přehled dokumentace](../README.cs.md)

## Reakce na události

Systémová událost **Rozhovor - založit nový** otevře prázdný uložený rozhovor stejně jako tlačítko **Nový rozhovor**. Předchozí rozhovor zůstane v knihovně. Výchozí povel je **nový rozhovor** (anglicky **new conversation**). Spouštěcí fráze, repliku, animace i dvojklik nastavíš v **Nastavení → Reakce na události**. Reakce se přehraje po založení rozhovoru. Pokud už výchozí frázi používá jiná událost, zůstane v daném jazyce pole nové události prázdné.

**Otázka - hlasový vstup dokončen** (`question-input-completed`) oznamuje dokončení rozpoznané hlasové otázky před předáním přepisu do chatu. Není to povel k ukončení nahrávání. Dřívější událost `question-end` se při načtení uloženého nastavení automaticky převede včetně vazeb stavů; přiřazené animace a vlastní úpravy zůstanou zachované.

Systémová událost **Odpověď - nemluv** (výchozí povel **nemluv**, anglicky **stop speaking**) zastaví aktuální čtení a potlačí další automatické hlasové úseky téže odpovědi. Generování textu pokračuje do chatu; poslouchání, hudba a taneční režim zůstávají zapnuté. Další odpověď se opět čte podle nastavení a umlčenou odpověď lze ručně přehrát nebo zopakovat. Událost se nastavuje jako ostatní systémové položky; v již uloženém vlastním seznamu ji zapni a nastav jí fráze. Výchozí reakce je tichá.

Systémová událost **Odpověď - zopakuj** znovu přečte celou poslední odpověď v aktuálním chatu, včetně mimiky, pohybů rtů a reakcí na emoji stejně jako při běžném čtení. Výchozí povely jsou **zopakuj** a **zopakuj to** (anglicky **repeat** a **repeat that**). Fráze, dvojklik i doprovodné repliky a animace nastavíš jako u ostatních systémových událostí. Případná doprovodná replika dohraje před opakováním odpovědi. Událost nevytváří novou odpověď modelu. V již uloženém vlastním seznamu událostí se nová systémová položka zobrazí vypnutá; zapni ji a nastav její fráze podle potřeby.

**Nastavení → Reakce na události** je společný seznam s rozbalovacími detaily. Systémové události mají pevnou funkci a název z překladů. Vlastní události mají upravitelný název a neprovádějí systémovou operaci. Podle typu události nastavíš zapnutí, české a anglické spouštěcí fráze a repliky, přiřazené animace, náhodný výběr jedné nebo postupné přehrání všech, časování, odstup opakování a případné oblasti dvojkliku. Pořadí vybraných animací mění šipky. Systémová funkce smí mít pouze jednu definici a stejná fráze nesmí patřit dvěma událostem dostupným ve stejném kontextu.

U reakce **Denní přehled** nastavíš zapnutí povelu a jeho spouštěcí fráze. Obsah přehledu a automatické čtení se nastavují v [Integracích](calendar-and-weather.cs.md#denní-přehled).

V **Nápovědě → Povely** klikni na název ve sloupci **Akce**. Nastavení se otevře na kartě **Reakce na události**, rozbalí příslušnou událost a posune ji do zobrazení. Povely k uložení a smazání paměti vedou na společnou reakci **Znalosti – změněno**.

Pokud český hlasový povel nevyvolá běžnou shodu, Mika u povelu do pěti slov bez oslovení zkusí vynechat samostatná slova `si` a `mi`. Takto porovná pouze vyslovený povel s celými uloženými frázemi a spustí reakci jen při shodě s jedinou dostupnou událostí. Například pro „zopakuj mi to“ stačí uložit „zopakuj to“. Fráze uložená se `si` nebo `mi` je při tomto porovnání stále vyžaduje. Přepis řeči i text odesílaný do chatu se zachovávají v původním znění.

Editor zobrazuje fráze a odpovědi pouze pro aktuální jazyk komunikace; druhá jazyková verze zůstává uložená a lze ji otevřít přepnutím jazyka. Spouštěcí fráze i odpovědi používají pouze aktuální jazyk komunikace, bez přechodu na druhý jazyk při prázdném seznamu. Fráze obsahují povel bez společného oslovení: nejvýše 20 frází pro každý jazyk; vyhodnocená fráze má nejvýše 80 znaků, ICU šablona nejvýše 1000 znaků. Replik je nejvýše 40 pro každý jazyk a čtou se vybraným TTS hlasem s hlasitostí hlasových reakcí bez LLM. Používá se jazyk komunikace. Prázdné fráze vypnou hlasovou aktivaci; prázdné texty ponechají událost tichou a prázdné animace ponechají jen hlas nebo systémovou operaci. Při výslovném povelu odstup omezuje řeč, nikoli provedení operace. Pozdrav spojený s otázkou nevkládá samostatnou uvítací repliku.

Povel nejprve spustí svoji reakci a zároveň může začít systémová operace. I „Už poslouchám hudbu“ tak může zaznít před dokončením otevření zdroje. Neúspěch se zařadí až za celou původní repliku i animaci: **Chyba** představuje technické selhání, **Zamítnutí** odmítnutý nebo nedostupný požadavek. Každá má vlastní hlas a animace. Jejich vlastní selhání už nevyvolává další chybové události. Nová otázka, požadavek, přerušení či **Zastavit vše** zruší čekající reakce i následné opravy; již provedené operace se tím nevracejí zpět.

Na Questu vybereš stejnou oblast jako při dvojkliku pravou spouští nebo krátkým spojením
palce a ukazováčku pravé ruky. Levou spouští nahraješ otázku. Pohlazení po hlavě a plácnutí
do dlaně mají vlastní volby ve stejném seznamu. [Ovládání v MR](avatar.cs.md#ovládání-v-mr).

**Vyzkoušet reakci** přehraje aktuální hlas a pohyb bez systémové operace a bez změny odstupu skutečných událostí. Změny se ukládají automaticky; textové úpravy po krátké pauze v psaní. Výběr animací a oblasti dvojkliku jsou vedle sebe. Vlastní položky lze přidávat a mazat; systémové lze vypnout nebo změnit jejich vazbu, jejich název se neupravuje. Definice animací už nemají vlastní fráze ani spouštěče. Jedna aktivace vyvolá jednu událost.

Seznam `eventReactions` používá distribuční hodnoty z `config.defaults.json` a uživatelské hodnoty z `.local/config.json`. Prázdný seznam `[]` explicitně vypne přiřazení a nevrací výchozí hodnoty. Fráze, animační výběry, dvojkliky a intervaly opakování se nastavují výhradně u událostí. Metadata animací obsahují pouze vlastnosti pohybu a popis; jazykové profily obsahují oslovení a hlas. Historické spouštěcí klíče animací se nepodporují. Kamerové příkazy se převedly jednorázově. Zachovávají se vlastní texty, prázdné hodnoty a jazykové varianty.

## Hlasové projevy z textu

V **Nastavení → Hlasové projevy** vytvoř pojmenovaný projev. Vyber hlas ElevenLabs. Pokud máš pro odpovědi model bez zvukových značek, Mika k vytvoření projevů použije Eleven v4. Každou variantu napiš na vlastní řádek, třeba `[thoughtful] Hmm…` nebo `[laughs]`. K samotné značce Mika automaticky přidá krátkou větu. Vlastní větu ke střihu můžeš připsat za ` | ` na stejném řádku. Při generování s větou Mika pomocí časových údajů Scribe a tiché mezery oddělí projev od řeči. Klíč potřebuje přístup k syntéze a pro střih také k přepisu. Příklady jsou v [seznamu zvukových značek ElevenLabs](https://elevenlabs.io/blog/elevenlabs-audio-tags-list#human-like-reaction-audio-tags-list).

**Vygenerovat projev** po úspěchu nahradí všechny dosavadní varianty. Každou si můžeš přehrát zvlášť. Při události Mika vybírá mezi uloženými variantami náhodně. **Přehrát projev** používá společnou hlasovou frontu, hlasitost hlasových reakcí a zvolený zvukový výstup. Změnu hlasu nebo modelu Mika označí u uloženého zvuku. Při přechodu na Piper či XTTS, bez klíče, při vyčerpaných kreditech nebo po neúspěšné syntéze či střihu dál funguje poslední uložený klip.

V **Reakcích na události** a v nastavení konverzačních reakcí se nadále vybírá stejná položka knihovny. Přehrávání funguje i offline a nikdy nespouští generování. Katalog a WAVy jsou ve výchozím nastavení v `.local/vocal-reaction-library/`.

### Hlasové vyplnění čekání a limity nahrávání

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

Nevolá se LLM a průpovídka se nezapisuje do historie chatu. Průpovídky a textové repliky událostí,
včetně ručních náhledů, sdílejí lokální cache syntetizovaného zvuku s
[odpověďmi do pěti slov](speech-synthesis.cs.md). Čitelný index
`.local/speech-audio-cache.json` uvádí text, jazyk, engine, model, hlas a použité nastavení.
Klíč položky odpovídá názvu WAV souboru v `.local/speech-audio-cache/`.
Při shodě se použije uložený zvuk bez další syntézy a čerpání kreditů ElevenLabs.
Cache uchovává nejvýše 512 souborů o celkové velikosti do 128 MiB a uvolňuje nejdéle nepoužité
nahrávky. Jeden klip může mít nejvýše 4 MiB. Chybějící nebo poškozené audio se vytvoří znovu.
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
