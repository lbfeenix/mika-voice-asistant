# ChatGPT, Ollama a webové vyhledávání

[Přehled dokumentace](../README.cs.md)

## Výběr poskytovatele a modelu

V **Nastavení → AI model a chat (LLM)** zvol **Ollama** nebo **ChatGPT** a potom konkrétní model.
V [Ollamě](https://github.com/ollama/ollama) Mika načítá konverzační modely ze spuštěné služby na `127.0.0.1:11434`.
Po instalaci nebo odebrání modelu klikni na **Obnovit modely**. Pokud Ollama nabízí i cloudové
modely, seznam je označí ikonou cloudu. Volby pro každého poskytovatele se pamatují samostatně.
ChatGPT je výchozí poskytovatel.

ChatGPT a cloudové modely Ollamy jsou dostupné po potvrzení dospělé osoby v [Ochrana soukromí a online služby](privacy.cs.md). Automatické požadavky na pozadí s využitím předplatného ChatGPT vyžadují samostatný souhlas. Místní modely Ollamy tento souhlas nepotřebují.

Mika posílá Ollamě u každého požadavku `think: false`. Počet vrstev GPU nastavíš v **Nastavení → AI model a chat (LLM)**; výchozí hodnota `0` vynutí CPU, `-1` nechá výběr na Ollamě a kladná hodnota omezí počet vrstev na GPU.
Výchozí nastavení spouští místní modely na CPU. O vypnutí přemýšlení Mika žádá i u
překladů, souhrnů a navazujících kol po volání nástroje. U modelů bez možnosti vypnutí použije
Ollama nejnižší dostupnou úroveň přemýšlení. Hardware cloudových modelů určuje Ollama Cloud.
Vedle vrstev GPU lze nastavit **Dobu držení modelu v paměti** po skončení požadavku.
Hodnota 0 místní model ihned uvolní. Delší doba pomáhá zrychlit navazující dotazy,
protože model zůstane načtený. Výchozí volba respektuje nastavení serveru Ollama
(standardně 5 minut).
V chatu se při generování zobrazí dočasný stav požadavku a případný výstup `thinking`
z Ollamy. Položka **Nástroje Ollamy** ukazuje nástroje nabídnuté modelu a nástroje,
které si vyžádal. Po dokončení, chybě nebo přerušení stav zmizí.
Pokud má místní model Ollama k dispozici nástroje Home Assistanta, nejprve dostane aktuální
nabídku a krátký kontext. Model ve strukturovaném výstupu vybere první nástroj s argumenty
nebo vrátí prázdný výběr. Mika výsledek ověří před provedením. Běžná konverzační odpověď
používá dostupnou historii.
Při výběru reakce model rozlišuje jednorázovou nakonfigurovanou akci a průběžný režim,
například tanec do rytmu hudby. U obecných příkazů Home Assistantu pro zapnutí a vypnutí
Mika vyžaduje název zařízení, případně místnost nebo patro spolu s jedním typem zařízení.

Přepnutí modelu pokračuje ve stejném uloženém rozhovoru. Použitý model dostane otázku a
dostupný kontext podle nastavených limitů včetně obsahu paměti a profilu, pokud jsou zapnuté.
Před přechodem do cloudu Mika upozorní na předání kontextu. Pokud stejný cloudový poskytovatel
už v rozhovoru odpověděl po poslední místní odpovědi, Mika může další otázky posílat automaticky
podle nastavení diktování. Když je potřeba potvrzení, přepis počká v poli na ruční odeslání.
Při nedostupnosti poskytovatele Mika zobrazí chybu a počká na výběr uživatele.

Přesné místní povely a hlasové funkce jsou na poskytovateli nezávislé. Volné formulace
místních povelů vyžadují podporu nástrojů v modelu. Ollama přijímá dokumenty zpracované
jako text a u modelů s podporou obrazu také obrázky. Přímé přílohy PDF jsou dostupné u ChatGPT.
Webové vyhledávání a ovládání Home Assistanta lze používat s ChatGPT nebo s místním modelem
Ollamy s podporou volání nástrojů.

Volba **Ukládat podrobné záznamy požadavků LLM** je výchozím stavem vypnutá. Při zapnutí
se do `logs/llm-requests.jsonl` přidávají celé otázky, kontext, přílohy, instrukce, volání
a výsledky nástrojů i odpovědi. Protokol může obsahovat citlivé údaje a vypnutí jej nesmaže.

## Připojení ChatGPT a první odpověď

1. Pokud běží stará verze serveru, ukonči ji Ctrl+C. Znovu spusť `start.cmd` a obnov stránku (případně Ctrl+F5).
2. V části **Odpověď od ChatGPT** klikni **Continue with ChatGPT**.
3. V okně OpenAI se sám přihlas svým účtem Plus a zkontroluj povolení pro aplikaci **Mika**.
   Kromě přihlášení musí být povoleno **čerpání předplatného ChatGPT**. Není potřeba vkládat API klíč ani kupovat kredity.
4. Po přesměrování zpět do aplikace se načtou modely dostupné pro tvůj účet. Vyber model.
5. Napiš otázku do pole **Tvoje otázka** a klikni **Odeslat otázku** (nebo Ctrl+Enter).
6. Odpověď se zobrazuje postupně. Další otázka dostane historii tohoto rozhovoru.
7. Po hlasovém přepisu se text převezme do prázdného pole otázky. Lze také kliknout **Použít poslední přepis**.
   Text můžeš upravit a odešle se až tlačítkem **Odeslat otázku**.

Připojení používá společné limity předplatného, nevytváří novou zásobu používání.
Nemá přístup k existujícím chatům a paměti v ChatGPT. Podrobnosti jsou v kapitolách [Připomínky](calendar-and-weather.cs.md#připomínky), [Home Assistant](home-assistant.cs.md#home-assistant-přes-místní-mcp) a [Aktuální informace z internetu](#aktuální-informace-z-internetu).
Modely se načítají z účtu; žádný placený API klíč ani alternativní účtování se automaticky nepoužije.
Dostupnost čerpání předplatného lze definitivně ověřit až přihlášením uživatele a první skutečnou odpovědí.

**Nový rozhovor** založí nový uložený chat. Historie přežije restart serveru.
Při změně účtu nebo odhlášení se založí nový aktivní chat; staré místní rozhovory se nemažou a nejsou oddělené podle účtu OpenAI.
Nedokončené a chybové výměny se archivují, ale neposílají modelu jako hotová historie. Podrobnosti popisuje kapitola [Úložiště, zálohy a správa rozhovorů](conversation.cs.md#úložiště-zálohy-a-správa-rozhovorů).

## Uložení přihlášení

Připojení (včetně stabilního ID této instalace, účtů a obnovovacích tokenů) je v `.local/connections.dpapi`,
šifrované Windows DPAPI pro aktuálního uživatele Windows. Složka `.local` je v `.gitignore` a server ji neservíruje.
Přístupové a obnovovací tokeny se neposílají frontendovému JavaScriptu a neukládají se do localStorage ani logů.
Soubor nelze jednoduše přenést na jiného uživatele nebo počítač; nesdílej jej.
Jednotlivé uložené účty/workspaces lze vybrat před opětovným přihlášením; jejich registrace a tokeny jsou oddělené.
**Odhlásit připojení** se pokusí zrušit obnovitelnou relaci u OpenAI a vymaže lokální tokeny.
Pokud síťové odhlášení selže, aplikace to oznámí a můžeš připojení odpojit v nastavení ChatGPT.

## Aktuální informace z internetu

U **ChatGPT** je volba **Povolit hledání aktuálních informací na internetu** výchozí zapnutá
v **Nastavení → AI model a chat (LLM)** a ukládá se společně s ostatním nastavením. Pro novou otázku aplikace
předá modelu nástroj `web_search`; model rozhoduje o jeho použití podle otázky. Instrukce požadují
vyhledání aktuálních informací, například předpovědi počasí, zpráv, cen nebo otevírací doby.
Do kontextu se předává i aktuální místní datum a čas. U počasí je potřeba určit město nebo obec.

Při vyhledávání se objeví **Hledám na internetu…**. Když služba vrátí citační údaje, Mika zobrazí
klikatelné odkazy v seznamu **Zdroje** pod odpovědí. Text se zobrazuje průběžně a při zapnutém
průběžném čtení může hlas začít už během psaní odpovědi. Zdroje se doplňují, jakmile dorazí.
Pokud model vloží odkaz přímo do textu, Mika může podržet část od tohoto odkazu, aby z ní po
doručení citačních údajů odstranila duplicitní odkaz.
Webové vyhledávání běží na straně OpenAI přes stejné připojení a předplatné,
aplikace nezakládá další placenou službu a nepoužívá žádný API klíč jako náhradní fakturaci.
Funkčnost byla ověřena skutečným požadavkem přes připojený účet a model `gpt-6.1-sol`.
Podpora dalších modelů a limity se mohou lišit; při odmítnutí nástroje se zobrazí chyba místo tichého
přechodu na neověřenou odpověď. Volbu lze vypnout pro běžný rozhovor bez vyhledávání.

Použití nástroje: [oficiální dokumentace OpenAI](https://developers.openai.com/api/docs/guides/tools-web-search).

U **Ollamy** je hledání výchozí vypnuté. Ve stejné sekci vyber místní model se schopností
`tools` a v části **Webové vyhledávání** nastav poskytovatele. Volbu potvrď tlačítkem
**Uložit nastavení vyhledávání**. ChatGPT má vlastní nezávislý přepínač.

- **DDGS** vybírá vyhledávač automaticky a funguje bez účtu a API klíče. U oblasti hledání
  můžeš zvolit **Automaticky podle jazyka rozhovoru** (Česko při češtině, globální oblast
  při angličtině), **Česko** nebo **Globální**. Balíček se instaluje při spuštění `setup.cmd`.
  [Dokumentace DDGS](https://pypi.org/project/ddgs/).
- **Hledání vypnuto** vypne webový nástroj pro místní model.
- **Ollama Web Search** vyžaduje [API klíč Ollama](https://ollama.com/settings/keys), který Mika
  chrání účtem Windows. Služba může vyžadovat kredity nebo předplatné. Při ověření 27. listopadu
  2026 vrátil účet bez kreditů HTTP 402. [Dokumentace Ollama Web Search](https://docs.ollama.com/capabilities/web-search).

Mika pošle krátký dotaz vytvořený modelem a předá modelu až pět výsledků. Model je zpracuje
místně. Mika zobrazí průběh hledání a odkazy připojí v seznamu **Zdroje** pod odpovědí i v historii.
Jestliže hledání selže, Mika zobrazí důvod u otázky.

Fungování DDGS uživatel potvrdil při běžném používání Miky. Při živé zkoušce vrátilo odkazy
na ČHMÚ a Zoo Praha. Pro vlastní zkoušku můžeš napsat „Vyhledej na webu dnešní otevírací dobu
Zoo Praha a uveď odkaz na zdroj.“ Pod odpovědí se po úspěšném hledání zobrazí seznam zdrojů.
Další možný poskytovatel je [SearXNG](../FUTURE_WORK.cs.md#-searxng-jako-další-poskytovatel-webového-vyhledávání).
