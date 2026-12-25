# Desktopová aplikace

[Přehled dokumentace](../README.cs.md)

## Desktopový prototyp: postavička na ploše

**Funkční vývojová varianta potvrzená uživatelem 19. listopadu 2026.** Po společném
vyzkoušení a následných opravách uživatel potvrdil, že postavička na ploše funguje
podle jeho očekávání. Tato varianta zůstává základem dalšího vývoje; ovládání ještě
potřebuje doladit. Potvrzení běžného použití není dokončením distribučního balíčku
ani úplným ověřením všech zařízení, monitorů a dlouhodobého provozu.

**Aktuální směr po dohodě z 19. listopadu 2026:** přednost má reálné používání,
doladění GUI a ovládání a hlavně celého nastavení. Další rozšiřování, včetně vnímání
oken a ikon na ploše, zůstává odložené; náměty eviduje FUTURE_WORK.cs.md.

První vývojová verze pro Windows používá [Electron](https://www.electronjs.org/) a současný Python backend. V připraveném projektu
spusť jednou `npm ci` a `npm run setup:desktop`, potom `start-desktop.cmd` nebo `npm run desktop`.
Spouštěč `start-desktop.cmd` předá start nekonzolovému Pythonu a ihned skončí; okno cmd může jen krátce probliknout. Mika zůstane běžet samostatně. Chyby spouštěče se zobrazí v dialogu a výstup desktopového procesu se ukládá do `logs/desktop-launcher.log`. Příkaz `npm run desktop` ponechává terminál pro vývojovou diagnostiku.
Samostatný krok `setup:desktop` stáhne připnutý Electron runtime. Nadále je potřeba připravené
Python prostředí podle běžného postupu instalace; nejde ještě o instalátor pro čistý počítač.
Před použitím ukonči běžnou Miku v prohlížeči i její server, aby současně neběželi dva asistenti
nad stejnými daty. Desktop používá současná nastavení, historii, modely a vlastní prostředky;
profil vloženého prohlížeče a oprávnění zařízení jsou samostatné. Desktopový obal podporuje
načtení pojmenovaných mikrofonů, kamer a zvukových výstupů pro hlavní místní stránku aplikace.
Po aktualizaci desktopové kontroly oprávnění je potřeba aplikaci úplně ukončit a znovu spustit.
Při výběru obalu dokumentace [pywebview](https://pywebview.flowrl.com/) neuváděla podporu průhledného okna na Windows.

Kontrolu oprávnění ve skutečném Electronu spustí `node scripts/check_desktop_media.cjs`: používá
umělý mikrofon a kameru a ověřuje seznamy zařízení i otevření a uvolnění obou typů streamu.
Volba `--legacy` reprodukuje původní chybné zamítnutí seznamů. Volba `--hardware-list` pouze
načte počty skutečných zařízení bez otevření mikrofonního nebo kamerového streamu; výstup
případného uloženého protokolu patří do `logs/`.
Při vývojové zkoušce se načetlo 8 mikrofonních vstupů, 2 kamery a 10 zvukových výstupů.

- Ikona **Postavička na ploše** v titulkové liště přepne stejné okno na průhlednou postavičku.
  Ikona **Otevřít hlavní okno** vrátí celé rozhraní. Stránka, rozhovor ani hlasové úlohy se při přepnutí nespouštějí znovu.
- Hlasový nebo textový povel k otevření vizualizace z postavičky přepne stejné okno do
  hlavního interaktivního prostoru s malým avatarem nebo Jarvisem. Uzavřením poslední
  vizualizace se obnoví desktopový režim a jeho poloha. Hlas a rozhovor zůstávají společné.
- Okno přesouvej za levou část titulkové lišty s ikonou aktivního avataru a názvem Mika. V režimu
  postavičky připíná ikona připínáčku okno nad ostatní okna. Ikona kurzoru přepíná propouštění
  kliknutí mimo geometrii postavy a ovládací prvky. Průhledné části
  textur uvnitř geometrie mohou kliknutí zachytit. Dvojkliky na postavu zůstávají dostupné;
  při zapnutých Proklicích je kamera zamčená. Vypnuté Prokliky odemknou stejné ovládání jako
  v běžném okně: levé tažení otáčí pohled, pravé jej posouvá a kolečko přibližuje či oddaluje.
- Nativní ikona okna a ikona u hodin používají soubory z `web/assets/favicon`. Při změně mezi
  běžným avatarem a Jarvisem se obě ikony přepnou.
  Přepnutí Prokliků samo záběr neresetuje; výchozí záběr postavičky je celotělový.
- Obrázkové pozadí, rám, podlaha, podstavec a vržený stín na ploše se v režimu postavičky
  dočasně skryjí. Po návratu se zachová původní nastavení. Stavová bublina a indikátor mikrofonu
  zůstávají zobrazené; lišta se v tomto prototypu automaticky neskrývá.
- Ikona u hodin nabízí návrat do hlavního okna, postavičku a ukončení. Minimalizace aplikaci
  neukončuje; k návratu lze použít dvojklik na ikonu. Křížek aplikaci i její vlastní backend ukončí.
- Backend používá volný místní port a záznam provozu v `logs/desktop.log`. Při zavření desktopu
  dostane požadavek na řádné ukončení včetně hlasových procesů. Další spuštění stejného desktopu
  aktivuje existující okno. Technický profil je v `.local/desktop-profile/`.

V hlavním okně zůstávají zaoblené rohy průhledné i při posouvání obsahu.

Velikost obou režimů lze měnit tažením za kteroukoli hranu nebo roh okna. Vlastní úchyty
zachovávají průhlednost a zůstávají aktivní i při zapnutých Proklicích. Nejmenší velikost je
360 × 240 bodů (nebo dostupná menší pracovní plocha); roztahování se omezuje na pracovní plochu
monitoru, na kterém začalo. Tlačítko **Maximalizovat** vedle minimalizace roztáhne okno
na pracovní plochu aktuálního monitoru. Hlavní panel Windows zůstane viditelný u kteréhokoli
okraje. Dalším kliknutím obnovíš velikost a polohu okna před maximalizací.
Přepnutím mezi hlavním oknem a postavičkou maximalizaci ukončíš.

Výchozí rozměry a volby jsou
v `config.defaults.json` pod `desktop`;
vlastní hodnoty patří do stejnojmenné sekce `.local/config.json`. Přepínače Navrch/Prokliky
platí do ukončení aplikace a nepřepisují uloženou konfiguraci. Zapnuté funkce zvýrazňuje podtržení
v barvě motivu. Stav uvádí také popisek při najetí myší. Umístění oken se zachovává mezi
režimy během jednoho spuštění a omezuje na pracovní plochu dostupného monitoru.

Více monitorů a různá DPI, souběh s hrami a dlouhodobý hlasový provoz vyžadují další praktické
ověření. Instalační balíček, automatické aktualizace, automatický start a úplné ověření volitelných
hlasových instalací jsou stále budoucí práce. Samostatné webové spouštění přes `start.cmd` zůstává dostupné.
