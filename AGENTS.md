# Projektové pokyny

## Log files

- Store saved test output and diagnostic logs in `logs/` under the project root, never directly in the root directory.
- Create the directory before redirecting output. Keep non-log test artifacts in `test-output/`.

## Dvojjazyčná dokumentace

- Keep sections in both `FUTURE_WORK.cs.md` and `FUTURE_WORK.md` ordered by heading icon: first 💡, then ✔️, then ❌. Preserve this grouping when adding sections or changing their status.
- Při každé změně dokumentace README aktualizuj současně českou verzi `README.cs.md` i anglickou verzi `README.md`.
- Při každé změně seznamu budoucích úkolů aktualizuj současně českou verzi `FUTURE_WORK.cs.md` i anglickou verzi `FUTURE_WORK.md`.
- Udržuj obě jazykové verze obsahově shodné, včetně stavu úkolů, rozhodnutí a odložení implementace. Změnu jedné verze dokonči odpovídající změnou druhé ve stejném pracovním kroku.

## Language of code

- Communicate with the user in Czech.
- Write all text in code, including comments, docstrings, messages and other string literals, strictly in English, except for explicit translations and localized content.

## Oddělení dat od kódu

- Upravitelná obsahová data (například knihovny průpovídek, texty postavy a jejich překlady) neukládej přímo do zdrojového kódu.
- Pro sdílená konfigurační data používej uživatelské hodnoty v `.local/config.json` a distribuční výchozí hodnoty v `config.defaults.json`; jiné obsahové prostředky patří do samostatných datových souborů.
- Zachovej uživatelské úpravy a explicitní prázdné hodnoty při použití výchozích hodnot. Přidání, úprava ani odstranění obsahových položek nesmí vyžadovat změnu aplikačního kódu.
