# Projektové pokyny

## Zachování uživatelských změn

- Změny provedené uživatelem považuj za záměrné. Před úpravou zkontroluj aktuální obsah a existující změny v dotčených souborech. Pokud nevíš, kdo změnu provedl, zachovej ji stejně jako uživatelskou změnu.
- Na existující změny navazuj a zachovej je i v souborech, které sám upravuješ. Uživatelskou změnu přepiš nebo vrať pouze na výslovný pokyn uživatele. Pokud je pro splnění úkolu nutné do ní zasáhnout a pokyn není jasný, popiš konkrétní střet a nejprve se zeptej.

## Spouštění testů

- Po změně spusť testy relevantní pro upravenou část projektu, i když jde o drobnou změnu.
- Všechny testy spusť před každým commitem nebo na výslovné vyžádání uživatele.

## Log files

- Store saved test output and diagnostic logs in `logs/` under the project root, never directly in the root directory.
- Create the directory before redirecting output. Keep non-log test artifacts in `test-output/`.

## Dvojjazyčná dokumentace

- Hlavním zdrojem dokumentace jsou české verze `README.cs.md` a `FUTURE_WORK.cs.md`.
- Při běžné práci čti pouze příslušnou českou verzi. Anglické protějšky `README.md` a `FUTURE_WORK.md` nečti ani nenačítej společně s českými verzemi; obě jazykové verze čti pouze při překladu a kontrole jejich synchronizace před commitem.
- Sekce v souboru `FUTURE_WORK.cs.md` řaď podle ikony v nadpisu: nejprve 💡, poté ✔️ a nakonec ❌. Toto seskupení dodržuj i při přidávání nových sekcí nebo změně jejich stavu.
- Při každé změně dokumentace README aktualizuj pouze českou verzi `README.cs.md`, anglickou verzi `README.md` aktualizuj podle české verze pouze před každým commitem.
- Při každé změně seznamu budoucích úkolů aktualizuj pouze českou verzi `FUTURE_WORK.cs.md`, anglickou verzi `FUTURE_WORK.md` aktualizuj podle české verze pouze před každým commitem.
- Před commitem aktualizuj anglickou jazykovou verzi souborů `README.md` a `FUTURE_WORK.md` aby byla s českou verzí obsahově shodná včetně tabulek, řazení, stavu úkolů, rozhodnutí a odložení implementace.

## Evidence budoucích úkolů

- Do `FUTURE_WORK.cs.md` ani TODO seznamů nezapisuj potřebu uživatelského, ručního, vizuálního či poslechového ověření již hotové práce. Uživatel funkce průběžně kontroluje při používání a nalezené chyby sám hlásí; hotovou práci neponechávej mezi otevřenými úkoly jen kvůli této kontrole.
- Eviduj konkrétní zbývající implementaci, nahlášené chyby a dohodnutá rozšíření. Technické ověření potřebné k návrhu nové funkce nebo přípravě dosud nedokončené distribuce může být součástí příslušného úkolu.

## Language of code

- Communicate with the user in Czech.
- Write all text in code, including comments, docstrings, messages and other string literals, strictly in English, except for explicit translations and localized content.

## Code formatting

- Follow `.prettierrc.json` for JavaScript, HTML and CSS, and `ruff.toml` for Python. Use a target line width of 100 characters, two spaces for web code and four spaces for Python.
- Write readable code with one statement per line and blank lines between logical sections. Keep new and edited code consistent with the configured formatters.
- Use the pinned development tools: `npm ci` and `.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt`.
- After editing, format only the changed source files with `npx prettier --write <files>` or `.\.venv\Scripts\python.exe -m ruff format <files>`. Use `npm run format:check` to check the full source tree when needed. Avoid repeatedly reformatting unchanged files.
- `npm run format` formats all project-owned source files. Never format generated bundles, third-party libraries, downloaded assets or user data. Respect `.prettierignore` and Ruff exclusions.
- Ruff is used only through `ruff format`; linting is not part of this workflow.

## Řazení položek a seznamů

- Všechny výpisy položek a seznamy řaď abecedně podle jména.
- Pokud seznam obsahuje systémové i uživatelsky přidané položky, zobraz nejprve systémové položky a poté uživatelsky přidané. Obě skupiny řaď samostatně abecedně podle jména.

## Oddělení dat od kódu

- Upravitelná obsahová data (například knihovny průpovídek, texty postavy a jejich překlady) neukládej přímo do zdrojového kódu.
- Pro sdílená konfigurační data používej uživatelské hodnoty v `.local/config.json` a distribuční výchozí hodnoty v `config.defaults.json`; jiné obsahové prostředky patří do samostatných datových souborů.
- Zachovej uživatelské úpravy a explicitní prázdné hodnoty při použití výchozích hodnot. Přidání, úprava ani odstranění obsahových položek nesmí vyžadovat změnu aplikačního kódu.
