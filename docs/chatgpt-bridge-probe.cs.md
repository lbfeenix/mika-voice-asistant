# Experiment: Mika ↔ ChatGPT

Účelem je rozhodnout, zda ChatGPT může vést rozhovor s využitím svých připojených služeb,
zatímco místní Mika zachová hlas, avatar, analýzu hudby a tanec. Nejde o přestavbu aplikace.

## Závěr a zakonzervování — 17. listopadu 2026

Experiment byl technicky úspěšný. Uživatel potvrdil obousměrné předávání, místní hlas,
navazující otázky se zachováním kontextu, tanec při rozhovoru i dotaz na Google Kalendář
položený hlasem přímo Mice. Kalendář připojený v ChatGPT poskytl data bez vlastní integrace Googlu v Mice.

Jako hlavní způsob používání Miky se tato varianta nezavádí. Prvotní nastavení pluginu, tunelu,
klienta a oprávnění je pro běžného uživatele příliš složité. Další překážkou je nutnost otevřít
a aktivovat panel v příslušném rozhovoru; test opakovaně čekal na převzetí otázky, dokud uživatel
nezavolal `mika_open_probe` a nezapnul **Arm forwarding**.

Prototyp, testy a následující reprodukční postup zůstávají zachované pro případný návrat.
Nejde o aktivní vývojový úkol ani doporučené spouštění. Běžná Mika používá vlastní dosavadní
dotazy přes ChatGPT API se stávajícím přihlášením a lokální správou historie a paměti.
Spouští se přes `start.cmd` nebo `python -m mika.server --open`, bez `--chatgpt-bridge-probe`.
Bez přepínače nejsou panel ani endpointy `/probe/` dostupné; klient tunelu není potřeba.
Lokální nástroje a profil tunelu lze ponechat neaktivní. Vzdálený tunel a plugin se nemažou automaticky.

Pro občasné předání osobních informací je preferovaný ruční přenos: nechat ChatGPT připravit
zkontrolovaný přehled a vložit jej do místní paměti Miky. Při aktualizaci nahradit původní záznam.
Automatická synchronizace paměti ani převzetí celé historie nejsou součástí tohoto výsledku.

## Stav ověření

- Místní stavový automat, HTTP/MCP přenos, korelace odpovědí, zrušení, časový limit a ochrany původu: automaticky otestováno.
- Směrování přepisu do mostu, návrat do běžného režimu a jednorázové předání odpovědi řeči: otestováno v [jsdom](https://github.com/jsdom/jsdom).
- Základní obousměrný cyklus ve webovém ChatGPT: uživatel potvrdil funkčnost 17. listopadu 2026.
  Otázka „Kolik je šest krát sedm?“ získala odpověď „Šest krát sedm je čtyřicet dva.“;
  snímek ukázal návrat odpovědi do Miky a uživatel potvrdil její slyšitelné přehrání.
- Uživatel dále potvrdil hlasové otázky přes místní Miku, správnou odpověď na navazující otázku,
  přímou promluvu přes `mika_say` i další promluvu bez opětovného přidání pluginu v témže rozhovoru.
- Při puštěné hudbě Mika podle uživatele tančila a současně zodpověděla otázku.
- Uživatel potvrdil i přečtení Google Kalendáře v ChatGPT a slyšitelné předání přehledu
  Mice přes `mika_say`. Mika pro tento test neměla vlastní připojení ke Googlu.
- Uživatel následně potvrdil také dotaz na kalendář hlasem přímo v Mice, po aktivaci panelu v ChatGPT.
- Desktopový klient, synchronizace rtů, skrytý panel a dlouhodobá spolehlivost: živé ověření zatím neprovedeno.

Při přípravě nebyl dostupný hostitel ovládání prohlížeče ani nativních aplikací.
Uživatel následně vytvořil soukromý tunel, připojil plugin a provedl první úspěšný živý test.

## Spuštění a připojení

1. Zastav běžný server Miky a spusť jej s experimentálním přepínačem:

   ```powershell
   .\.venv\Scripts\python.exe -m mika.server --chatgpt-bridge-probe --open
   ```

   Použije běžný port, nastavení, hlasy i avatar. Nemění výchozí konfiguraci.
   Používá běžné místní úložiště aplikace; nejde o oddělený datový profil.
   Obsah testovacích otázek a odpovědí drží most pouze v paměti do restartu.
   Otázky předané ChatGPT podléhají ukládání a nastavení daného rozhovoru ChatGPT.

2. Zpřístupni **pouze MCP endpoint** `http://127.0.0.1:<port>/probe/mcp` přes
   [Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels).
   Je potřeba `tunnel_id`, klient tunelu a jeho runtime API klíč. Klíč nevkládej do chatu ani do repozitáře.
   Pro HTTP profil použij tento endpoint jako `--mcp-server-url` podle aktuální nápovědy klienta.
   Tunel předává pouze volání MCP; nezpřístupňuj celý web Miky veřejným reverzním proxy.

3. V ChatGPT Plugins zvol přidání vlastního MCP serveru, připojení **Tunnel** a svůj tunel.
   Přístup řídí soukromý tunel; tento testovací MCP endpoint neimplementuje vlastní OAuth.
   Přesný postup a dostupnost závisejí na účtu a prostředí:
   [oficiální připojení pluginu](https://developers.openai.com/plugins/deploy/connect-chatgpt).

4. V novém testovacím rozhovoru vyber plugin a požádej o zavolání `mika_open_probe`.
   Panel po inicializaci vypíše skutečné schopnosti hostitele. Musí nabízet `message` a `serverTools`.
   Zvol **Arm forwarding**. Panel musí zůstat otevřený; nejde o službu na pozadí.

5. V místním panelu Miky zvol **Enable bridge**, napiš otázku a **Send test question**.
   Potom vyzkoušej místní mikrofon se zapnutým automatickým odesíláním přepisů.
   Běžné odesílání otázky do samostatného modelu je během aktivního mostu blokované.
   Hlasové místní povely zpracované před vznikem přepisu, včetně hudby a tance, zůstávají místní.

6. ChatGPT má obdržet otázku s identifikátorem a zavolat `mika_reply` s odpovědí a stejným ID.
   Mika ji předá existující místní syntéze řeči. Zkontroluj vybraný nainstalovaný hlas a zvuk.
   Stav `delivered` znamená předání události řečovému modulu, nikoli potvrzení slyšitelného přehrání.

7. Pro promluvu zahájenou přímo v ChatGPT je k dispozici samostatný nástroj `mika_say` s argumentem `text`.
   Po aktualizaci serveru restartuj Miku se stejným experimentálním přepínačem, obnov místní stránku,
   v nastavení pluginu ChatGPT obnov seznam nástrojů a začni nový testovací rozhovor s vybraným pluginem.
   Klienta tunelu nech běžet. V Mice zapni most a v textovém ChatGPT požádej:
   „Zavolej mika_say s textem: Toto je přímý test z ChatGPT.“
   Tento nástroj nepotřebuje předchozí otázku z Miky ani aktivované automatické předávání panelu.
   Nezastoupí však již čekající testovací otázku; nejprve ji dokonči nebo zruš.
   Uživatel potvrdil živý test této cesty i navazující promluvu v témže rozhovoru.

Panel Miky ukazuje zdroj `mcp:mika_reply` nebo `mcp:mika_say` a ID cyklu. Taková odpověď vstoupila
přes MCP nástroj; běžné `/api/chat/send` vrací při zapnutém mostu HTTP 409.
Běžná textová odpověď ChatGPT ani věta „Předávám Mikě“ samy o sobě nástroj nespustí.
Použití pluginu v nativním hlasovém režimu ChatGPT je nutné ověřit samostatně; hlasový vstup přímo
do Miky používá její vlastní přepis a je odlišnou cestou.

## Co měřit v desktopu i na webu

| Zkouška | Podmínka úspěchu | Dosavadní živý výsledek |
| --- | --- | --- |
| Základní cyklus a místní hlas | Odpověď z ChatGPT se vrátí do Miky a je slyšitelná | Potvrzeno uživatelem 17. listopadu 2026 |
| Psaná otázka | Otázka se objeví v ChatGPT a odpověď se vrátí Mice | Neověřeno |
| Hlasová otázka | Místní přepis vyvolá odpověď bez ručního potvrzení každé otázky | Potvrzeno uživatelem s aktivovaným panelem |
| Dvě navazující otázky | ChatGPT zachová kontext téhož rozhovoru | Potvrzeno uživatelem |
| Hlas a avatar | Je slyšet místní hlas a funguje synchronizace rtů | Neověřeno |
| Hudba a tanec | Mika při hudbě tančí a zodpoví otázku | Potvrzeno uživatelem; podrobný průběh přechodů a dlouhodobý běh neověřeny |
| Skrytý panel / okno | Zaznamenat, zda tok pokračuje a za jakých podmínek se zastaví | Neověřeno |
| Zrušení / pozdní odpověď | Zrušená nebo prošlá odpověď se nepřehraje | Neověřeno |
| Google Calendar | ChatGPT použije vlastní připojený kalendář a předá výsledek Mice | Uživatel potvrdil dotaz v ChatGPT přes `mika_say` i hlasový dotaz přímo Mice s aktivovaným panelem |

Začni nesoukromou otázkou, například jednoduchým výpočtem. Kalendář přidej až po ověření přenosu.
Zaznamenej prostředí, počet nutných kliknutí, latenci a konkrétní chyby do `logs/`.
Opakované čtení panelu nezpůsobuje samo o sobě volání modelu; předaná otázka už je běžný požadavek ChatGPT.

## Omezení a návrat

- Jeden server obsluhuje jeden čekající testovací cyklus; nezkoušej desktop a web současně.
- Odpověď musí přijít do 180 sekund. Při chybě předání se otázka automaticky neposílá znovu.
- Plugin neodposlouchává všechny odpovědi ani zvuk hlasového režimu ChatGPT. Dostane jen výslovná volání `mika_reply` a `mika_say`.
- Automatické předávání vyžaduje otevřený a aktivovaný panel. Chování na pozadí musí potvrdit živý test.
- V testovacím MCP endpointu nejsou obecné přístupy k souborům, shellu ani Google účtu.
- Vypni most pomocí **Disable bridge**, panel v ChatGPT deaktivuj a zavři. Pro úplné odstranění testovacích endpointů restartuj server bez přepínače.

Pokud je nutné každou otázku ručně potvrzovat, otevřený panel nelze spolehlivě udržet nebo je odezva
nevhodná pro hlasový rozhovor, tato varianta nesplnila zamýšlený účel. Samostatná Mika zůstává použitelná.

## Automatické kontroly

```powershell
.\.venv\Scripts\python.exe -m unittest tests.test_bridge_probe -v
node tests/test_bridge_probe.cjs
```

Při ukládání výstupu použij `logs/`. Testy nevyžadují účet, model ani připojení ke Googlu.
