# Budoucí práce

[English](FUTURE_WORK.md) | **Čeština**

Poznámka z dohody s uživatelem, 5. listopadu 2026.
Jde o odložené úkoly k budoucímu řešení, nikoli o zadání k okamžité implementaci.
Při zápisu této poznámky se aplikační kód nemění.

## Trvalá historie rozhovorů

Základ implementován po následném souhlasu uživatele: SQLite, správa rozhovorů, export JSON/Markdown,
obnova po restartu, stavy nedokončených odpovědí, denní zálohy a serverový `config.json`.
Přílohy jsou samostatně v `.local/files/`, v SQLite zůstávají metadata. Zálohy zahrnují i soubory
a aplikace umí místně vytvořit TXT/MD/CSV/JSON z odpovědi modelu.
Kontext se zatím omezuje na poslední dokončené výměny. Automatické souhrny a vyhledávání starších pasáží zbývají.

- Ukládat otázky a odpovědi tak, aby přežily restart serveru.
- Umožnit více samostatných rozhovorů a jejich opětovné otevření.
- Vyřešit správu, mazání a případný export historie.
- Rozlišovat dokončené, přerušené a chybové výměny.
- Navrhnout, jak dlouhé rozhovory zkracovat či shrnovat při sestavování kontextu.

## Relevantní dlouhodobá paměť

Základní ručně vyplňovaný profil je implementovaný v serverové konfiguraci: oslovení, tykání/vykání,
jazyk, délka odpovědí, informace o uživateli a vlastní pokyny. Následující automatická paměť a výběr relevantních informací zbývají.

- Uchovávat důležité informace o uživateli, jeho preferencích a projektech i napříč rozhovory.
- Pro aktuální otázku vybírat relevantní vzpomínky a pasáže z historie; neposílat vždy celý archiv.
- Rozlišit původní zprávy, souhrny a odvozené informace, včetně jejich zdroje a stáří.
- Umožnit uživateli paměť zobrazit, opravit, odstranit a řídit, co se má uchovávat.

## Načítání běžných konverzací z ChatGPT

- Prozkoumat import vybraných konverzací nebo uživatelem dodaného exportu historie.
- Umožnit v importovaných konverzacích vyhledávat a přikládat relevantní části do kontextu.
- Vyřešit opakované importy, aktualizace a duplicity; zachovat zdroj konverzací.
- Před implementací znovu ověřit tehdy dostupná oficiální rozhraní a oprávnění.
- Současné přihlášení Sign in with ChatGPT neposkytuje přístup k běžným chatům ani vzpomínkám.
  Import archivu sám o sobě nezajišťuje živou synchronizaci nových chatů.

## Podpora jiných LLM

- Umožnit kromě ChatGPT použít jiné poskytovatele i lokální modely, například přes Ollama.
- Oddělit poskytovatele LLM od STT, TTS, historie a paměti tak, aby šel vyměnit bez přepisování celé aplikace.
- Vyřešit výběr modelu, streamování, přerušování a rozdílné možnosti kontextu jednotlivých poskytovatelů.
- Určit pravidla pro sdílení historie a paměti mezi poskytovateli a srozumitelně zobrazovat, kam se text odesílá.
- Zachovat rozpočtovou preferenci uživatele: bez dalšího předplatného, přednostně zdarma a lokálně;
  případné výdaje nejvýše přibližně 15 USD jednorázově bez nového souhlasu s jiným rozpočtem.

## Rozhodnutí ponechaná na později

- Úložiště historie je SQLite a společná konfigurace JSON. Vyhledávání a případné embeddingy pro paměť zatím nejsou vybrané.
- Není rozhodnuto, co se bude pamatovat automaticky a co jen po výslovném uložení uživatelem.
- Dlouhodobá paměť, import běžných chatů z ChatGPT a další poskytovatelé LLM zůstávají odložené.


## Doplňkové kosti a vlastní výrazy v animacích VRMA

Odloženo po dohodě s uživatelem 6. listopadu 2026; nyní neimplementovat.

- U animace umožnit vypsat skutečně animované kosti a výrazy a porovnat je s vybraným avatarem.
- Rozlišit podporované, chybějící a zatím nepřehrávané stopy; přítomnost kosti v souboru sama neznamená, že je animovaná.
- Prozkoumat například pohyb kočičích uší nebo ocasu: může být řízen vlastními kostmi či vlastními výrazy, nikoli standardní humanoidní kostrou.
- Případně doplnit jednoduché přiřazení vlastních kostí/výrazů ke konkrétnímu modelu; nerozpoznávat doplňky automaticky jako podmínku implementace.
- Chybějící cílové kosti či výrazy bezpečně přeskočit a přehrát zbytek; při nulovém využitelném pohybu dát srozumitelnou informaci.
- Zvážit podporu čistě výrazových VRMA, které současný import odmítá bez rotací humanoidních kostí.
- Zachovat přednost artikulace, mrkání a vlastní mimiky aplikace při případném přehrávání výrazů ze souboru.


## Nastavitelné délky přechodů animací a póz

Námět z 6. listopadu 2026; po dohodě s uživatelem odloženo, nyní neimplementovat.

- Zvážit samostatnou délku náběhu a návratu pro každou animaci; u statických póz také délku výdrže.
- Rozlišit prolínání uvnitř časové osy klipu od samostatného přechodu do počáteční pózy před přehráním celého klipu a návratu po jeho konci.
- Zachovat současné individuální přechody vestavěných gest a automatické vyhlazování přerušení, dokud se nenavrhne společné ovládání.
- Delší prolínání uvnitř klipu může potlačit začátek či konec pohybu; ošetřit krátké klipy a srozumitelně vysvětlit dopad nastavení na celkovou délku.
- Samotná interpolace neřeší kolize končetin ani kontakt chodidel s podlahou; složitější přechody a mezistavy lze připravit v Blenderu.


## Audio odpovědí: záměrně bez trvalého ukládání

Rozhodnutí uživatele z 6. listopadu 2026; jde o žádoucí chování, nikoli chybějící funkci.

- Vygenerované audio odpovědí neukládat trvale do souborů, SQLite ani záloh historie.
- Při opakovaném přehrání odpovědi znovu vygenerovat TTS z uloženého textu podle aktuálně zvoleného hlasu a jeho nastavení.
- Uživatel bude hlas dále měnit a ladit; přehrávání starého uloženého audia by obcházelo aktuální volby.
- Dočasné držení audia v paměti pro právě přehrávanou odpověď a frontu vět je v pořádku; nezavádět automatickou trvalou audiohistorii.

## Samostatný jazyk hlasového výstupu: zážitek jako film s titulky

Námět z 6. listopadu 2026; po dohodě s uživatelem odloženo, nyní neimplementovat.

- Umožnit mluvit česky a dostávat české textové odpovědi LLM, ale poslouchat jejich anglický překlad; cílem je pocit jako při sledování filmu v cizím jazyce s českými titulky.
- Přidat samostatný jazyk hlasového výstupu, výchozí podle jazyka komunikace, a vybírat hlasy i knihovnu hlasů podle něj; zachovat nezávislé nastavení STT.
- Před TTS přeložit odpověď do zvoleného jazyka hlasového výstupu. Samotný výběr cizojazyčného hlasu text nepřeloží; český originál ponechat v chatu a historii.
- Vyřešit překlad při postupném předčítání, pořadí úseků, přerušení a opakované přehrání; posoudit prodlevu a zachování významu při překladu po větách.
- Případné časování či zvýrazňování českého textu podle cizojazyčného audia navrhnout později; překlad může změnit délku a členění vět.
- Zachovat rozhodnutí neukládat audio trvale; při opakovaném přehrání respektovat aktuální jazyk a hlas.
