# Ochrana soukromí a online služby

Mika je aplikace provozovaná na tvém počítači. Při prvním spuštění si zvol, zda chceš používat pouze místní AI, nebo také online služby. Toto nastavení lze změnit v **Nápověda → Ochrana soukromí a online služby**.

## Věk a osobní údaje dětí

Online služby Miky jsou určeny pouze dospělým. Děti musí používat místní režim. Do online služeb neposílej osobní údaje dětí ani tehdy, když online služby používáš jako dospělý. Pokud je v profilu zvolen věk pod 18 let, Mika blokuje online AI služby. Věková skupina v profilu sama o sobě neověřuje skutečný věk.

## Co Mika ukládá

- Rozhovory, paměť, témata, projekty, připomínky, profil a nastavení jsou uloženy na tvém počítači. Přílohy a zálohy mohou obsahovat osobní údaje.
- Přístupové tokeny a uložené API klíče jsou chráněny Windows DPAPI. Vymazat je můžeš odpojením účtu nebo klíče v nastavení příslušné integrace.
- Mika neposílá tvoje rozhovory, nahrávky, přihlašovací údaje ani profil automaticky vývojáři. Diagnostické logy, pokud je zapneš, a soubory sdílené s podporou mohou obsahovat citlivý obsah. Před sdílením jej odstraň. Dotazy k ochraně soukromí v Mice můžeš řešit prostřednictvím repozitáře, případné citlivé detaily řeš soukromě podle jeho bezpečnostních pravidel. Dotazy k údajům odeslaným poskytovatelům směřuj také na příslušného poskytovatele.
- Nastavení, historii a zálohy spravuj v aplikaci podle [návodu k nastavení](settings.cs.md) a [správě rozhovorů](conversation.cs.md).

## Spárovaná zařízení

Při párování předá [Android](mobile.cs.md) počítači název modelu telefonu pro seznam zařízení.
Všechny spárované telefony mají přístup ke stejným datům Miky. Telefon šifruje místní kopii
dat a čekající položky klíčem z Android Keystore. Přístup můžeš odebrat na PC. Pro vymazání
místní kopie použij volbu odpojení v telefonu.

S otázkou může telefon poslat čas, časové pásmo a po udělení oprávnění i přibližnou polohu.
Systémové hlasové služby Androidu mohou používat internet. V režimu **MIKA PC** se zvuk pro přepis
a text pro syntézu předávají službě vybrané na počítači. [Quest](avatar.cs.md#mika-na-meta-quest-3s)
používá čas a výchozí místo z PC.

Čtení údajů z Health Connect a odesílání denních souhrnů na PC nastavuješ zvlášť pro každý údaj.
Sdílení s PC i přidávání souhrnů do rozhovoru jsou ve výchozím stavu vypnuté. Po zapnutí druhé
volby dostává vybraný model včetně online služeb s každou otázkou dostupné souhrny za posledních
sedm dní. Vypnutí volby zastaví přidávání souhrnů k dalším otázkám. Odpovědi v historii zůstanou.

## Místní a online zpracování

Gemini TTS je v současném vydání dočasně deaktivované z právních důvodů a žádné požadavky této integrace se Googlu neodesílají.

- Místní Ollama, Whisper, Piper a XTTS zpracovávají konverzaci nebo hlas na tvém počítači. Stažení modelů a aktualizací může vyžadovat internet.
- ChatGPT a cloudové modely Ollamy dostávají otázku, příslušnou historii, přílohy, zapnutý profil, paměť, a podle nastavení i polohu a výsledky nástrojů. ChatGPT neumožňuje přímý přístup k historii tvého účtu ChatGPT. Podmínky a zásady zpracování upravují [OpenAI](https://openai.com/policies/privacy-policy/) a [Ollama Cloud](https://ollama.com/privacy).
- ElevenLabs při online STT dostává zvuk mikrofonu, včetně zachycených úseků před rozpoznáním oslovení. Při online TTS dostává text určený k přečtení. Gemini TTS dostává text určený k přečtení. Provozovatelé nakládají s daty podle svých podmínek. Google může využívat obsah bezplatného API ke zlepšování produktů; pro uživatele v EHP, Švýcarsku a Spojeném království platí pravidla zpracování dat placených služeb i při čerpání bezplatné kvóty, takže Google jejich vstupy a výstupy ke zlepšování produktů nepoužívá. Používání Gemini API a jeho zpřístupňování dalším uživatelům podléhá samostatným věkovým, účelovým a regionálním omezením. [ElevenLabs](https://elevenlabs.io/privacy-policy), [Google Gemini API](https://ai.google.dev/gemini-api/terms).
- Další připojené služby mohou přijímat vlastní data, například vyhledávací dotaz, polohu pro počasí, údaje kalendáře, požadavky na vývojové agenty nebo požadavky Home Assistantu. Místní režim blokuje online AI, webové hledání z Ollamy, přístup ke Google Kalendáři, počasí a geokódování, spouštění vývojových agentů a přístup ke vzdálenému Home Assistantu. Stažení veřejných dat a místní síťové funkce mohou nadále využívat síť. Dítě nesmí používat vzdálené služby připojené prostřednictvím dalších integrací.

## Použití předplatného ChatGPT

Přihlášením k ChatGPT můžeš využít způsobilé požadavky z vlastního předplatného. Zpřístupnění předplatného Mice se potvrzuje u OpenAI. Omezení čerpání platí stejně jako v ChatGPT; zkontroluj [správu čerpání](https://chatgpt.com/#settings/Usage) a [podmínky Sign in with ChatGPT](https://openai.com/policies/sign-in-with-chatgpt-terms/).

Automatické požadavky na pozadí pro třídění témat a vytváření souhrnů využívají předplatné pouze po samostatném výslovném souhlasu níže. Souhlas lze kdykoli odvolat. Ručně vyžádané operace můžeš provádět i bez tohoto souhlasu.

Účet nebo online služby můžeš kdykoli odpojit. Změnu režimu provedeš níže; výběr místního režimu zablokuje nové požadavky k online AI službám a přihlášení ChatGPT, zachová nastavení a historii.
