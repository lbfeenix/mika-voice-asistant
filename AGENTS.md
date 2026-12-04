# Project instructions

## Preserve user changes

- Treat changes made by the user as intentional. Before editing, inspect the current contents and existing changes in the affected files. If you cannot identify who made a change, preserve it as you would a user change.
- Build on existing changes and preserve them even in files you edit. Overwrite or revert a user change only when explicitly instructed to do so. If the task requires changing it and the instruction is unclear, describe the specific conflict and ask first.

## Run tests

- After a change, run the tests relevant to the affected part of the project, even for a small change.
- Run all tests before every commit or when explicitly requested by the user.

## Log files

- Store saved test output and diagnostic logs in `logs/` under the project root, never directly in the root directory.
- Create the directory before redirecting output. Keep non-log test artifacts in `test-output/`.

## Bilingual documentation

- The Czech documentation is the source of truth: `README.cs.md`, the Czech topic files in `docs/`, and `FUTURE_WORK.cs.md`.
- In `README.cs.md` and `README.md`, keep a brief introduction to Mika followed by an index that links to topic files in `docs/`. Sort each index alphabetically by its link labels. Put detailed documentation in the relevant topic file.
- Name new topic files with the same English basename in both languages, for example `docs/speech-synthesis.cs.md` in Czech and `docs/speech-synthesis.md` in English.
- During routine work, read and update only the relevant Czech documentation. Update `README.cs.md` when the introduction or topic index changes. Read the English counterparts alongside the Czech sources only when translating or checking synchronization before a commit.
- Group sections in `FUTURE_WORK.cs.md` by their heading icon, with 💡 first, then ✔️, then ❌. Keep this grouping when adding sections or changing their status.
- For future work changes, update only `FUTURE_WORK.cs.md` during routine work.
- Before each commit, synchronize `README.md`, the English topic files in `docs/`, and `FUTURE_WORK.md` from the Czech sources. Preserve content, tables, section order, task status, decisions and implementation deferrals. Verify that links and section anchors point to the matching language wherever a counterpart exists.

## Track future work

- Do not record the need for user, manual, visual or listening checks of completed work in `FUTURE_WORK.cs.md` or TODO lists. The user checks features through regular use and reports any bugs they find. Close completed work even when such a check is pending.
- Record concrete remaining implementation, reported bugs and agreed enhancements. Technical verification needed to design a new feature or prepare an unfinished distribution may be part of the relevant task.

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

## Sort items and lists

- Sort all item listings and lists alphabetically by name.
- When a list contains both system and user-added items, show system items first, then user-added items. Sort each group alphabetically by name.

## Keep data separate from code

- Keep editable content such as remark libraries, character lines and their translations out of source code.
- Put shared configuration values set by the user in `.local/config.json` and distribution defaults in `config.defaults.json`. Store other content in separate data files.
- Preserve user edits and explicitly empty values when applying defaults. Adding, editing or removing content must work without changes to application code.

## Build form controls

- Keep the design consistent across forms. Reuse existing designs or CSS classes whenever possible.

## Style interface typography and controls

- Use the shared font sizes from `web/styles/style.css` at every viewport width. Use --font-size-badge only for badges containing at most three words or a number, --font-size-note for supplementary text such as hints and metadata, and --font-size-standard for standard text, field labels, buttons, links, disclosure summaries and section headings. For H1 - H6 use corresponding predefined sizes --font-size-h...
- Use H1 - H6 for real headings not in settings texts for highlighting.
- Choose a clear, consistent appearance for each control based on its purpose. A button can use link styling and a link can use button styling. Avoid mixing visual cues from both styles on a single control when the result is ambiguous.
- Use theme accents where they identify interactive controls or their states, including tabs and carousel controls. Keep passive text and headings neutral when an accent would suggest that they are interactive. Preserve meaningful status colors.
- Fix specific ambiguities using the existing component styles.
