# Vývoj, struktura projektu a testy

[Přehled dokumentace](../README.cs.md)

## Struktura projektu

V adresáři `mobile/` je [aplikace pro Android](mobile.cs.md#sestavení-testovacího-apk-ve-windows).
Skript `scripts/package_mobile_avatar.py` pro ni připraví model a scénu z adresáře `web/`.

Python moduly aplikace jsou v `mika/`; server spustíte z kořene projektu příkazem `.\.venv\Scripts\python.exe -m mika.server --open` nebo pomocí `start.cmd`. `web/` obsahuje rozhraní prohlížeče, `data/` upravitelné obsahové prostředky, `scripts/` nástroje pro údržbu a diagnostiku a `tests/` automatické testy. Distribuční výchozí hodnoty zůstávají v `config.defaults.json`; uživatelská data v `.local/`.

Stránka rozhovoru a vyskakovací okna jsou v `web/index.html`. Při startu se obsah
`web/settings.html` vloží do dialogu Nastavení. Opakované prvky rozhraní jsou v HTML šablonách
(`<template>`). Každá šablona popisuje ucelený celek, například kartu, editor nebo opakovaný
řádek. Šablony nastavení jsou u příslušných částí v `web/settings.html`. JavaScript doplňuje data,
mění stav a připojuje obsluhu událostí přes atributy `data-*`, které slouží jako vazby mezi
šablonou a logikou. Pořadí prvků a třídy pro stylování lze upravit v HTML.
JavaScript přímo vytváří položky seznamů z dat, pomocná plátna pro snímání obrazu, odkazy pro
jednorázové stažení a prvky potřebné pro postupné načítání skriptů. HTML z Markdownu vzniká při
vykreslování textu zpráv. Styly jsou v `web/styles/` a načítají se bez samostatného sestavení.

Breakpointy viewportu jsou v `web/styles/breakpoints.json`. Při načtení CSS server v podmínkách
`@media` nahradí názvy jako `--breakpoint-tablet` šířkou v CSS pixelech. Po změně hodnot restartuj
server. JavaScript může stejné hodnoty načíst přes `import { BREAKPOINTS } from './breakpoints.mjs'`
a použít například ``matchMedia(`(width <= ${BREAKPOINTS.tablet}px)`)``.

Vyskakovací okna s atributem `data-popup` otevírá společná obsluha z `web/dialogs.js`. Okna lze posouvat
tažením za záhlaví a při otevřeném okně lze dál pracovat se stránkou. Otevírací tlačítko je zvýrazněné
a druhým kliknutím okno zavře. V Nápovědě a Znalostech lze karty přepínat myší, šipkami, Home a End.
Potvrzovací dialogy blokují interakci se stránkou, dokud uživatel neodpoví.

Vzhled oken vychází ze společného stylu `dialog` a záhlaví používají třídu `.popup-heading`.
Třída `.popup-heading-sticky` přichytí záhlaví při posouvání a jeho odsazení odvodí od odsazení okna.
Šířku lze upravit u konkrétního typu okna pomocí `--dialog-width`. Skupiny formulářových polí používají
`.form-fieldset` a rozložení sloupců určuje `.form-grid`.

Uložené výstupy testů a diagnostické logy patří do `logs/` v kořeni projektu. Git tento adresář ignoruje; ostatní testovací výstupy zůstávají v `test-output/`. Aplikace vypisuje provozní zprávy do konzole; přechody úsporného režimu navíc trvale zaznamenává do `logs/resource-saving.jsonl`.

## Automatické testy

Testy jsou ve složce [`tests/`](../tests/README.cs.md). Všechny Python testy spustí
`.\.venv\Scripts\python.exe -m unittest discover -s tests -t .`, JavaScriptové `npm run test:js`.

## Formátování kódu

Připnuté vývojové nástroje nainstaluj z kořene projektu:

```powershell
npm ci
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
```

`npm run format` formátuje vlastní JavaScript, HTML, CSS a Python projektu včetně skriptů a testů.
`npm run format:check` zkontroluje formátování bez změn souborů. Příkazy pro web a Python jsou dostupné
samostatně jako `format:web`, `format:web:check`, `format:python` a `format:python:check`.
Příkazy pro Python používají virtuální prostředí projektu ve Windows.

[Prettier](https://prettier.io/) používá `.prettierrc.json`. [Ruff](https://docs.astral.sh/ruff/) používá `ruff.toml` a spouští se pouze jako formátovač. Oba cílí
na řádky o 100 znacích, s odsazením dvěma mezerami pro web a čtyřmi pro Python. Linter není nastavený.
Generované balíčky ve `web/vendor/`, externí prostředky, upravitelná obsahová data a místní uživatelská
data jsou vynechaná. Verze formátovačů jsou připnuté v `package-lock.json` a `requirements-dev.txt`.

Při běžných úpravách formátuj jen změněné soubory pomocí `npx prettier --write <files>` nebo
`.\.venv\Scripts\python.exe -m ruff format <files>`. Editory mohou stejné formátovače spouštět při
ukládání; `.editorconfig` poskytuje základní odsazení a konce řádků. Při přidávání kódu dodržuj `AGENTS.md`.

## Záloha zdrojového kódu v Gitu

Repozitář obsahuje zdrojové soubory, testy, dokumentaci a připravené webové balíčky včetně záložní postavy.
Místní přihlášení, nastavení, rozhovory, přílohy v `files/` a vlastní avatary v `.local/` se do [Gitu](https://git-scm.com/) nepřidávají.
Vynechané jsou také `.venv/`, `node_modules/`, stažené `models/`, dočasné výstupy a soubory `.env`.
Pro nastavení a rozhovory používej [samostatné datové zálohy](conversation.cs.md#úložiště-zálohy-a-správa-rozhovorů); pro zálohu mimo počítač
zkopíruj denní ZIP i složku `backups/objects/` na jiné úložiště. Přihlášení v nich není zahrnuté.

Po dalších úpravách lze uložit novou verzi kódu těmito příkazy z adresáře projektu:

```powershell
git status
git add .
git commit -m "Popis provedených změn"
git push
```

`git status` ukáže změny, `commit` uloží místní verzi a `push` ji odešle do nastaveného vzdáleného repozitáře.
Předchozí commity zůstávají v historii. Na jiném počítači nejprve repozitář stáhni přes `git clone`
do nového adresáře a pokračuj [instalací](getting-started.cs.md#spuštění). Hotové webové balíčky jsou součástí repozitáře;
[Node.js](https://nodejs.org/en) je potřeba jen pro jejich změny a JavaScriptové testy.
