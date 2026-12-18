# Jazyky a překlady

[Přehled dokumentace](../README.cs.md)

## Čeština a angličtina

V bloku **Jazyky** v Nastavení rozhovoru se samostatně volí jazyk
rozhraní a komunikace. Rozpoznávání řeči může používat jazyk komunikace, konkrétně
češtinu/angličtinu nebo automatickou detekci; pro krátké povely doporučujeme konkrétní jazyk.
Změna jazyka komunikace zastaví probíhající naslouchání a hlasovou frontu; naslouchání potom znovu zapni.

Každý jazyk si uchovává vlastní oslovení asistenta, startovací a ukončovací frázi,
hlas a povely animací. České hodnoty zůstávají zachované. Anglické výchozí fráze jsou
`Hello Mika` a `Goodbye Mika`, povely například `Mika bow` nebo `Mika wave`.
V editoru reakcí na události upravuješ povely právě zvoleného jazyka komunikace; vlastní názvy,
popisy, chaty a zadané texty se automaticky nepřekládají. Jazyk odpovědí řídí volba
komunikace, případný výslovný požadavek v otázce má přednost.

### Upravitelná znění a ICU šablony

Editory průpovídek, reakcí na události a odpovědí Jarvise zobrazují pouze aktuální
**Jazyk komunikace**. Přepnutí načte druhou uloženou verzi; vlastní texty ani prázdné
hodnoty se tím nepřepisují. Novou průpovídku lze uložit pouze v jednom jazyce. Prázdná
verze znamená ticho, bez převzetí textu z druhého jazyka.

Ukládají se dvě jazykové verze, nikoli samostatné sady podle pohlaví. Text může být
obyčejný nebo používat pojmenované ICU proměnné a vnořené `select`. Podporované rodové
proměnné jsou `assistantGender` a `userGender`; větve mají názvy `female`, `male` a
povinné `other`. Rod uživatele i asistenta má pouze mužskou a ženskou volbu.
Větev `other` je technická kopie větve `male`, nikoli třetí rod; shodné mužské
a ženské tvary se ukládají bez větvení. Další ICU typy jako `plural`, formátování čísel nebo
datumů zatím podporované nejsou. Proměnné `{assistant}` a `{user}` doplňují jména;
`{reminder}` doplňuje text splatné připomínky. Doslovné složené závorky lze uzavřít
do apostrofů, například `'{user}'`. Hodnoty proměnných se znovu nevyhodnocují jako šablony.

Například jednu odpověď lze zadat na jediný řádek:

```text
{assistantGender, select, female {Jsem připravená.} male {Jsem připravený.} other {Jsem připravený.}}
```

Pod polem se u rodové šablony zobrazuje výsledek podle aktuálního nastavení. Rod se
vyhodnocuje místně také při přehrávání, rozpoznávání povelů a sestavení jejich nápovědy.
Každá náhodně vybíraná alternativa patří na vlastní řádek, celá její ICU šablona na
jeden řádek. U spouštěcí fráze může mít šablona až 1000 znaků, ale každá vyhodnocená
rodová varianta musí obsahovat nejvýše 80 znaků a nesmí kolidovat s jinou událostí.

V bloku **Jazyky** tlačítko **Přegenerovat ostatní jazyky** použije uložené texty
aktuálního jazyka jako zdroj a vybraným modelem připraví druhý jazyk. Zahrnuje
spouštěcí fráze a odpovědi událostí, průpovídky, odpovědi Jarvise a jazykové oslovení
asistenta. Zdrojové texty zůstanou zachované; cílový jazyk se nahradí včetně ručních
úprav. Prázdný zdroj vyprázdní příslušný cíl. Rozepsanou průpovídku nejprve uložte
nebo zrušte. Pro češtinu model dodá pouze ženské a mužské tvary
asistenta i uživatele (čtyři kombinace). Aplikace z rozdílů sama sestaví ICU větvení; shodné tvary
sloučí do obyčejného textu. Jde pouze o formát odpovědi během převodu: v konfiguraci
zůstávají dvě jazykové šablony. Uživatel nemusí potřebné rodové varianty doplňovat ručně.

Před spuštěním je vidět počet zdrojových textů a znaků, za běhu postup a tlačítko
**Zrušit generování**, po běhu vykázaná spotřeba tokenů, pokud ji služba poskytla.
Požadavky používají stejný vybraný model jako rozhovor, dávky po nejvýše 25 textech, žádnou historii rozhovoru
ani nástroje. Syntaxe, identifikátory, počty alternativ, délky, proměnné a kolize
povelů se kontrolují před společným uložením. Jazykovou kvalitu je vhodné prohlédnout
v editoru. Chyba nebo zrušení ponechá uložené texty zachované; změna textů nebo
zdrojového jazyka během přípravy zabrání přepsání novějšího nastavení.

Odpovědi používají přísné datové schéma; pomocné mezivýstupy modelu se neslučují
s finálním výsledkem. Pokud dávka neprojde kontrolou formátu nebo proměnných, zopakuje
se pouze tato dávka, nejvýše jednou. Hotové dávky se průběžně ukládají odděleně do
`.local/message-translation-progress.json` a při dalším spuštění se znovu použijí,
pokud se nezmění sada textů a související nastavení, model ani pokyny. Funguje to i
po restartu. Rozpracované překlady nejsou aktivními texty aplikace; ty se nahradí až
společným uložením platné sady. Úspěšný převod pomocný soubor odstraní. Zrušení nebo
chyba ponechá aktivní texty zachované a uchová již hotovou práci pro další pokus.
Při navázání se zobrazuje počet znovu použitých položek a součet vykázané spotřeby
zahrnuje i předchozí pokusy této rozpracované sady.

Shodné spouštěcí fráze uvnitř jedné události se v cílovém jazyce sloučí; zdrojové
varianty zůstanou zachované. Stejný povel u různých událostí se nesmí uložit, ani
pokud koliduje pouze některá rodová větev. Takové povely se automaticky opravují
samostatným požadavkem na vybraný model s kontextem příslušných funkcí a ostatních povelů,
nejvýše ve dvou opravných kolech a nadále v dávkách po nejvýše 25 textech.
Ostatní připravené překlady se znovu nepřekládají. Opravné dotazy se započítávají
do vykázané spotřeby. Nevyřešená kolize zobrazí
dotčené události a ponechá původní data zachovaná.

Počítadlo měří zpracované zdrojové položky. Po jeho naplnění následuje samostatný
stav kontroly a ukládání, případně opravování kolizí; úspěch potvrzuje až hláška
o přegenerování ostatních jazyků. Při úspěchu se zobrazí také počet sloučených
shodných variant povelů, pokud nějaké vznikly.

**Obnovit předchozí texty** vrátí sadu před posledním úspěšným přegenerováním, i po
restartu aplikace. Záloha je v `.local/message-translation-backup.json`. Pokud byly
texty od přegenerování znovu upravené, obnovení je odmítnuto, aby úpravy nepřepsalo.
Přepnutí jazyka ani rodu samo nepřekládá; uložené šablony fungují bez modelu.
Instrukce pro převod jsou samostatně v `data/message-translation.json`.

**Ověřený stav k 22. listopadu 2026:** převod všech 119 položek s vybraným modelem
`gpt-6-luna` úspěšně proběhl a byl uložen do aktivní Miky. Výsledek byl zkontrolován
přes API i v `.local/config.json`; anglické zdroje zůstaly zachované a předchozí sada
je dostupná k obnově. Jarvisova věta nyní obsahuje ICU a při ženském rodě se vyhodnotí
„A jak bych to mohla udělat?“. Hotové jsou také kontroly dat, opravy kolizí povelů,
zpracování finální strukturované odpovědi a navázání na dokončené dávky po chybě.
Úspěšný běh použil 5 požadavků a 35 592 vykázaných tokenů; dva živé ověřovací
běhy dohromady 10 požadavků a 50 447 tokenů. Jde o naměřenou spotřebu konkrétní
sady, nikoli odhad dalších převodů nebo procenta limitu předplatného.
Strukturální kontroly nezaručují přirozenost, styl ani zachování významu všech
hlášek; výsledky je potřeba průběžně kontrolovat v editoru i při používání.

**Odstranění neutrálního rodu a automatiky, 22. listopadu 2026:** nastavení,
generování, výběr hlasových předloh i místní vyhodnocení používají jen muže a ženu.
Při načtení se uložené rodové šablony převedou bez LLM: zachovají se ženské i mužské
tvary, původní `other` nahradí kopie mužské větve a shodné tvary se sloučí.
Například `{userGender, select, female {Nesouhlas} male {Nesouhlas} other {Nesouhlaste}}`
se změní na `Nesouhlas`. Původní automatická nebo neutrální volba přejde u uživatele
na muže a u asistenta na ženu; již výslovně zvolený rod zůstane zachovaný.
Místní konfigurace byla převedena: 36 šablon upraveno, z toho 24 zjednodušeno
na prostý text. U všech položek byla ověřena shoda původních a nových výsledků
pro všechny čtyři kombinace rodů.
Originální konfigurace se před zápisem uloží do `.local/gender-migration-backups/`.
Prázdné hodnoty, jména a ostatní ruční úpravy se zachovají. Stará záloha překladů
zůstává dostupná; při obnově se její šablony rovněž převedou. Rozpracované dávky
ve starém formátu se znovu nepoužijí, protože se změnilo schéma i pokyny.
Převod byl ověřen cílenými Pythonovými regresními a HTTP testy a všemi 128
JavaScriptovými testovacími soubory. Nové živé generování ani hlasový poslech
nebyly součástí ověření této migrace.

## Překlady rozhraní

Texty rozhraní jsou v `web/locales/cs.json` a `web/locales/en.json`.
Oba katalogy používají stejné anglické klíče (například `Languages` nebo
`Waiting for “{0}”.`); hodnoty obsahují překlad do daného jazyka. Kontextově odlišné
texty mají samostatné klíče, i když znějí v angličtině stejně. `{0}`, `{1}` označují
proměnné. Nové překlady odkazuj anglickým klíčem. Zdrojové popisky, chyby, komentáře
a instrukce modelu jsou anglicky. Starší české hlášky se stále dohledávají podle hodnot
českého katalogu, bez dalšího seznamu klíčů. České ukázky rozpoznávání, hlasové povely
a pravidla zkratek zůstávají jazykovými daty.
Překladová vrstva vynechává obsah zpráv, uživatelské názvy, hodnoty polí a přepisy.
