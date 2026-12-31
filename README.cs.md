# Mika - M.I.K.A. (My Intelligent Kinetic Assistant)

[English](README.md) | **Čeština**

> **Stav projektu:** Mika je v aktivním vývoji a její koncepce se stále vyvíjí.
> Funkce, vzhled, ovládání, architektura i formáty uložených dat se mohou kdykoli změnit.
> Zpětná kompatibilita mezi vývojovými verzemi zatím není zaručena. Náměty a hlášení chyb jsou vítané.

Mika je osobní AI asistentka pro Windows. Funguje v prohlížeči i jako desktopová aplikace.
Česky nebo anglicky s ní můžeš mluvit, psát si, diktovat text a nastavovat připomínky.
Pro rozhovor si můžeš vybrat ChatGPT nebo místní model v [Ollamě](https://github.com/ollama/ollama).
V přehledu Znalosti můžeš procházet uložené rozhovory, témata, texty v Paměti a projekty.
Můžeš si naplánovat opakované připomínky i úlohy pro vybraný model AI.
Mika umí číst denní přehled z kalendáře, úkolů a počasí. Když nemůže připomínku přečíst nahlas,
doručí ji ve Windows jako oznámení.

Mika může vystupovat jako animovaná 3D postava ve formátu VRM, která gestikuluje a tančí
podle hudby, nebo jako zvukově reagující kruhový Jarvis inspirovaný filmem *Iron Man*.
I během vyprávění můžeš Miku požádat, aby ti ukázala právě popisované místo na volitelné mapě světa.
Mika se přesune do rohu a pokračuje ve výkladu. Na stejné ploše můžeš procházet prostorovou mapu
znalostí nebo si ručně prohlédnout Zemi, družice a sluneční soustavu.

V rozhovoru můžeš přehrávat MP3 z místní knihovny nebo ovládat přehrávače, které zpřístupňují mediální relaci Windows.
Hlasové funkce i zobrazení lze zapínat samostatně.

**Cílové platformy.** Hlavní platformou Miky na počítači je Windows. Pro Android je dostupná
[testovací doprovodná aplikace](docs/mobile.cs.md). Do budoucna připadá v úvahu také Linux.
Zařízení Apple cíleně neblokujeme. Vývoj ani přípravu podpory pro ekosystém Apple neplánujeme,
pokud se situace zásadně nezmění.

Při první instalaci spusť `setup.cmd` a potom `start.cmd`. Podrobnosti jsou v [prvních krocích](docs/getting-started.cs.md#spuštění).

## Dokumentace

- [Animace a stavy avatara](docs/avatar-animations.cs.md)
- [Avatar, jeho vzhled a Jarvis](docs/avatar.cs.md)
- [Desktopová aplikace](docs/desktop.cs.md)
- [Diagnostika nahrávání a měření odezvy](docs/recording-diagnostics.cs.md)
- [Experimenty s modely a hlasy](docs/experiments.cs.md)
- [Home Assistant a místní nástroje](docs/home-assistant.cs.md)
- [Hudba a tanec avatara](docs/music-and-dance.cs.md)
- [ChatGPT, Ollama a webové vyhledávání](docs/model-providers.cs.md)
- [Interaktivní vizuální prostor](docs/avatar.cs.md#interaktivní-vizuální-prostor)
- [Jazyky a překlady](docs/localization.cs.md)
- [Kalendář, počasí a připomínky](docs/calendar-and-weather.cs.md)
- [Kamera, přítomnost a diktování](docs/camera-and-dictation.cs.md)
- [Mika v telefonu s Androidem](docs/mobile.cs.md)
- [Naplánované úlohy](docs/calendar-and-weather.cs.md#naplánované-úlohy)
- [Nastavení, profily a soukromí](docs/settings.cs.md)
- [Ochrana soukromí a online služby](docs/privacy.cs.md)
- [Reakce na události a průpovídky](docs/voice-reactions.cs.md)
- [Rešerše Last30days](docs/model-providers.cs.md#last30days-aktuální-veřejná-diskuse)
- [Rozhovory, paměť, projekty a přílohy](docs/conversation.cs.md)
- [Rozpoznávání řeči a naslouchání](docs/speech-recognition.cs.md)
- [Smíšená realita na Meta Quest 3S](docs/avatar.cs.md#mika-na-meta-quest-3s)
- [Spuštění, instalace a první kroky](docs/getting-started.cs.md)
- [Syntéza řeči a knihovna hlasů](docs/speech-synthesis.cs.md)
- [Vývoj, struktura projektu a testy](docs/development.cs.md)
- [Vývojové úlohy a limity Codexu](docs/development-tasks.cs.md)
- [Zbývající práce a odložené náměty](FUTURE_WORK.cs.md)
