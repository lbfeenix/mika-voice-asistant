# Development, project structure and tests

[Documentation index](../README.md)

## Project structure

The `mobile/` directory contains the [Android app](mobile.md#building-the-debug-apk-on-windows).
Run `scripts/package_mobile_avatar.py` to package the model and scene from `web/` for the phone.

Application Python modules live in `mika/`; run the server from the project root with `.\.venv\Scripts\python.exe -m mika.server --open` or `start.cmd`. `web/` contains the browser interface, `data/` editable content resources, `scripts/` maintenance and diagnostic tools, and `tests/` automated tests. Distribution defaults remain in `config.defaults.json`; user data stays in `.local/`.

The conversation page and popups are in `web/index.html`. At startup, `web/settings.html` loads
into the Settings dialog. Repeated interface elements live in HTML `<template>` elements.
Each template contains a complete card, editor, or repeated row. Settings templates sit near
the corresponding sections in `web/settings.html`. JavaScript fills in data, updates state,
and attaches event handlers using `data-*` attributes that connect the template to its logic.
You can change element order and styling classes in HTML.
JavaScript creates list items from data, auxiliary canvases for image capture, one-time download
links, and elements for incremental script loading. Message rendering converts Markdown to HTML.
Styles in `web/styles/` load without a separate build.

Viewport breakpoints live in `web/styles/breakpoints.json`. When serving CSS, the server replaces
names such as `--breakpoint-tablet` in `@media` conditions with widths in CSS pixels. Restart the
server after changing these values. JavaScript can load the same values with
`import { BREAKPOINTS } from './breakpoints.mjs'` and use them in a matching media query, for example ``matchMedia(`(width <= ${BREAKPOINTS.tablet}px)`)``.

The shared handler in `web/dialogs.js` opens popups marked with `data-popup`. Drag a popup by its
header and continue using the page while it is open. The opener stays highlighted. Click it again
to close the popup. Use the mouse, arrow keys, Home, and End to switch tabs in Help and Knowledge.
Confirmation dialogs block interaction with the page until the user responds.

Popups share the `dialog` style and use `.popup-heading` for headers. The
`.popup-heading-sticky` class keeps the header visible while scrolling and derives its offset from
the dialog padding. Set `--dialog-width` on a specific dialog type to adjust its width. Form field
groups use `.form-fieldset` and `.form-grid` defines the column layout.

Saved test output and diagnostic logs belong in `logs/` in the project root. This directory is ignored by Git; non-log test artifacts remain in `test-output/`. The application writes runtime messages to the console; resource-saving transitions are also persistently recorded in `logs/resource-saving.jsonl`.

## Automated tests

Tests are in [the tests directory](../tests/README.md). Run the Python suite with
`.\.venv\Scripts\python.exe -m unittest discover -s tests -t .` and the JavaScript suite with `npm run test:js`.

## Code formatting

Install the pinned development tools from the project root:

```powershell
npm ci
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
```

`npm run format` formats project-owned JavaScript, HTML, CSS and Python, including scripts and tests.
`npm run format:check` checks formatting without changing files. The web and Python commands are also
available separately as `format:web`, `format:web:check`, `format:python` and `format:python:check`.
The Python commands use the project's Windows virtual environment.

[Prettier](https://prettier.io/) uses `.prettierrc.json`. [Ruff](https://docs.astral.sh/ruff/) uses `ruff.toml` and runs only as a formatter. Both target
100-character lines, with two-space web indentation and four-space Python indentation. No linter is
configured. Generated bundles in `web/vendor/`, external assets, editable content data and local user
data are excluded. Formatter versions are pinned in `package-lock.json` and `requirements-dev.txt`.

For ordinary edits, format only the changed files with `npx prettier --write <files>` or
`.\.venv\Scripts\python.exe -m ruff format <files>`. Editors can use these same formatters on save;
`.editorconfig` supplies basic indentation and line endings. Follow `AGENTS.md` when adding code.

## Backing up source code with Git

The repository contains source files, tests, documentation and prepared web bundles, including the fallback avatar.
Local sign-in data, settings, conversations, attachments in `files/` and custom avatars in `.local/` are excluded from [Git](https://git-scm.com/).
So are `.venv/`, `node_modules/`, downloaded `models/`, temporary output and `.env` files.
Use the [separate data backups](conversation.md#storage-backups-and-conversation-management) for settings and conversations. For an off-computer backup,
copy both the daily ZIP and `backups/objects/` to another storage device. Sign-in credentials are not included.

Save a new code revision from the project directory with:

```powershell
git status
git add .
git commit -m "Describe the changes"
git push
```

`git status` shows changes, `commit` saves a local revision, and `push` uploads it to the configured remote repository.
Earlier commits remain in history. On another computer, first use `git clone` into a new directory,
then follow the [installation steps](getting-started.md#starting-the-app). Prepared web bundles are included in the repository;
[Node.js](https://nodejs.org/en) is only needed to rebuild them or run JavaScript tests.
