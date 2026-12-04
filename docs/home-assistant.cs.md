# Home Assistant a místní nástroje

[Přehled dokumentace](../README.cs.md)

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
