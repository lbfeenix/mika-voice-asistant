# Tests

**English** | [Čeština](README.cs.md)

Tests are separate from application files. Run the commands below from the project root.

Python (in the prepared virtual environment):

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -t . -v
```

JavaScript:

```powershell
npm run test:js
```

Alternatively, use `node tests/run-js.cjs`. This runner sets the working directory to the project root even
when launched elsewhere. JavaScript tests require development dependencies from `npm ci`.

Individual tests:

```powershell
.\.venv\Scripts\python.exe -m unittest tests.test_backend -v
node tests/test_settings_view.cjs
node tests/test_avatar_pose.mjs
```

Tests use synthetic responses and temporary storage; they do not sign the user in or send requests to OpenAI.
Sign-in tests exercise Windows DPAPI under the current user and may require environment permission to use it.

`tests/test_i18n.mjs` checks the interface, language profiles, commands and preservation of user content.
`tests/test_languages.py` checks persistence, STT, LLM context and TTS.
Speech queue tests also cover switching Czech/English voices and voice samples.
