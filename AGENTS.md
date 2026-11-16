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

## Code formatting

- Follow `.prettierrc.json` for JavaScript, HTML and CSS, and `ruff.toml` for Python. Use a target line width of 100 characters, two spaces for web code and four spaces for Python.
- Write readable code with one statement per line and blank lines between logical sections. Keep new and edited code consistent with the configured formatters.
- Use the pinned development tools: `npm ci` and `.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt`.
- After editing, format only the changed source files with `npx prettier --write <files>` or `.\.venv\Scripts\python.exe -m ruff format <files>`. Use `npm run format:check` to check the full source tree when needed. Avoid repeatedly reformatting unchanged files.
- `npm run format` formats all project-owned source files. Never format generated bundles, third-party libraries, downloaded assets or user data. Respect `.prettierignore` and Ruff exclusions.
- Ruff is used only through `ruff format`; linting is not part of this workflow.

## Oddělení dat od kódu

- Upravitelná obsahová data (například knihovny průpovídek, texty postavy a jejich překlady) neukládej přímo do zdrojového kódu.
- Pro sdílená konfigurační data používej uživatelské hodnoty v `.local/config.json` a distribuční výchozí hodnoty v `config.defaults.json`; jiné obsahové prostředky patří do samostatných datových souborů.
- Zachovej uživatelské úpravy a explicitní prázdné hodnoty při použití výchozích hodnot. Přidání, úprava ani odstranění obsahových položek nesmí vyžadovat změnu aplikačního kódu.
