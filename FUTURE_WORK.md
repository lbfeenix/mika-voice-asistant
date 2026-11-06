# Budoucí práce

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
