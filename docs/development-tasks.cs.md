# Vývojové úlohy a limity Codexu

[Přehled dokumentace](../README.cs.md)

## Hlasové zadávání vývojových úloh v projektech VS Code

Na záložce **Vývoj** v pravém panelu vyber agenta a zadej úplnou cestu ke složce
projektu. Mika si výběr zapamatuje. Zadání napiš přímo do panelu nebo řekni „Miko, vývojová úloha,
oprav chybu při ukládání a spusť testy“. Přepis se objeví jako upravitelný koncept. Odešli jej
tlačítkem **Spustit úlohu** nebo povelem „Miko, spusť vývojovou úlohu“. Zadání zůstane v poli i po
odeslání, takže ho můžeš upravit a použít znovu. Fráze, odpovědi a animace
upravíš v **Reakcích na události** pod **Vývoj – nadiktování zadání** a **Vývoj – spuštění úlohy**.

Přímé zadání projde z místního přepisu rovnou k vybranému agentovi. Se zapnutým konverzačním
modelem a jeho místními příkazy můžeš zadání formulovat i volně, třeba „Miko, popros Claude Code,
aby opravil ukládání“. Model určí agenta a nástroj vloží do konceptu původní text. Před odesláním
můžeš výběr v panelu opravit. Samotné spuštění použije přihlášení a případnou kvótu vybraného agenta.

- **Claude Code** používá adaptér `claude-agent-acp` v PATH. Adaptér je k dispozici jako samostatný
  balíček pro Windows nebo přes `npm install -g @agentclientprotocol/claude-agent-acp`.
  [Instalace adaptéru](https://github.com/agentclientprotocol/claude-agent-acp)
- **Codex** používá přihlášený `codex` v PATH a samostatnou relaci App Serveru s platnými
  oprávněními Codexu. [Codex App Server](https://learn.chatgpt.com/docs/app-server)
- **GitHub Copilot** používá přihlášený `copilot` v PATH s podporou ACP.
  [Copilot CLI a ACP](https://docs.github.com/en/copilot/reference/copilot-cli-reference/acp-server)

Mika zobrazuje stav úlohy, žádosti o schválení, výstup příkazů a soubory či rozdíly, které agent
nahlásí. Návratový kód se zobrazí, když ho agent poskytne. Tlačítko **Zastavit úlohu** přeruší běh.
Projekt i existující nahlášený soubor lze otevřít ve VS Code příkazem `code` z PATH. V projektech
s Gitem lze úplný stav pracovního stromu zkontrolovat v **Source Control**. Vývojová relace běží
v místním agentovi a pracuje s uloženými soubory. Obsah aktivní karty a označeného kódu je potřeba
v zadání popsat nebo uvést název souboru.

## Monitorování limitů Codexu

V nastavení **Monitorování využití Codexu** lze zapnout sledování
pětihodinového a týdenního limitu. Pod limity se zobrazuje zůstatek kreditů, pokud ho
Codex poskytne. Mika používá již nainstalovaný Codex CLI a účet
přihlášený v něm; tento účet i jeho limity se mohou lišit od připojení rozhovoru Miky.
Nejde o univerzální přehled všech limitů ChatGPT. Funkce je ve výchozím stavu vypnutá.

Monitor drží jeden vlastní skrytý proces `codex app-server --stdio`, inicializuje
JSON-RPC spojení a pouze čte účet a `account/rateLimits/read`. Na oznámení
`account/rateLimits/updated` reaguje novým načtením a stav kontroluje také přibližně
každých 60 sekund. Nespouští AI úlohy, nepřihlašuje nový účet, neukládá tokeny
a nemění procesy ani nastavení Codexu ve VS Code. Po výpadku spojení se automaticky
připojí znovu; při vypnutí funkce nebo ukončení serveru svůj proces ukončí.

Každý limit samostatně upozorní při zbývající kapacitě **pod 20 %**, **pod 10 %**
a při **0 %**. Při přeskočení více hranic přijde jen nejzávažnější aktuální upozornění.
Do historie oznámení se hned zapíše typ limitu a zbývající kapacita, i když je rozhraní zavřené.
Evidence hranic pro účty a období přežívá restart v `.local/codex-limit-alerts.json`;
obsahuje pouze otisky účtů, časy obnovy a dosažené hranice. Nové období potvrdí
čerstvá odpověď serveru, samotné uplynutí času nestačí. Neznámá, neúplná nebo prošlá
data jsou označena jako nedostupná a nevytvářejí falešné upozornění.

Pole **Text upozornění na limit** upravuje tutéž reakci jako událost
**Codex – upozornění na vyčerpání limitu** v editoru událostí, v jazyce rozhovoru.
Text lze zahrnout do běžného ručního generování jazyků; samotné monitorování
žádné překlady negeneruje. Šablona podporuje `{limit}`, `{remaining}` a `{reset}`,
případně běžné rodové ICU varianty. Upozornění používá standardní přehrávání reakcí
včetně přiřazených animací a hlasu. Bez otevřeného rozhraní proces dál sleduje limity;
čekající reakce se přehrají po připojení rozhraní. Záměrně prázdná knihovna událostí
zůstává prázdná.
