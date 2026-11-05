# Testy

Testy jsou oddělené od aplikačních souborů. Příkazy níže spouštěj z hlavního adresáře projektu.

Python (v připraveném virtuálním prostředí):

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -t . -v
```

JavaScript:

```powershell
npm run test:js
```

Případně přímo `node tests/run-js.cjs`. Tento spouštěč nastaví pracovní adresář projektu i při spuštění odjinud.
JavaScriptové testy potřebují vývojové závislosti z `npm ci`.

Jednotlivé testy:

```powershell
.\.venv\Scripts\python.exe -m unittest tests.test_backend -v
node tests/test_settings_view.cjs
node tests/test_avatar_pose.mjs
```

Testy používají syntetické odpovědi a dočasné úložiště; nepřihlašují uživatele a neposílají požadavky do OpenAI.
Testy přihlášení ověřují Windows DPAPI pod aktuálním uživatelem a mohou vyžadovat oprávnění prostředí k jeho použití.
