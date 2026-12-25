# Rozhovory, paměť a přílohy

[Přehled dokumentace](../README.cs.md)

## Formátování odpovědí

V **Můj profil → Zobrazení odpovědí** lze zvolit:

- **Prostý text**: zobrazí původní značky bez interpretace.
- **Markdown · CommonMark**: tučné písmo, kurzíva, nadpisy, seznamy, citace, odkazy a bloky kódu.
- **Rozšířený Markdown** (výchozí): navíc tabulky, přeškrtnutí, seznamy úkolů a automatické webové odkazy podle GFM.

Seznam úkolů vykreslí `- [ ] Čeká` jako prázdné políčko a `- [x] Hotovo` jako zaškrtnuté.
Stav políčka se mění úpravou zdrojového textu. Adresy s `https://`, `http://` nebo `www.` se mohou
vykreslit jako odkazy i bez zápisu `[text](adresa)`. E-mailové adresy zůstávají textem.

Volba se ukládá na server jako `responseFormat`, platí pro obě obrazovky a překreslí i uložené odpovědi.
Určuje pouze zobrazení; nemění instrukce LLM, historii ani text předaný hlasu. Uživatelovy zprávy zůstávají prostým textem.
Různé modely mohou vracet různá rozšíření nebo jen obyčejný text; aplikace formát automaticky neurčuje.
LaTeX a jiné značkovací jazyky zatím nemají zvláštní renderer.

Používá se místně přibalený [markdown-it](https://github.com/markdown-it/markdown-it), bez CDN.
HTML ve zprávách se nespouští, obrázky vložené Markdownem se nestahují a klikatelné jsou pouze odkazy HTTP/HTTPS bez přihlašovacích údajů.
Přílohy mají nadále své samostatné odkazy. Kód a tabulky lze vodorovně posouvat.
Při úpravě rendereru vytvoř balíček pomocí `npm.cmd run build:markdown`; licence jsou v `web/vendor/markdown.LICENSE.txt`.

## Obrázky a dokumenty

U otázky lze vybrat **Přiložit obrázek nebo dokument** v obou obrazovkách. Podporovány jsou:

- PNG, JPEG a WebP jako obrazové vstupy s vysokým detailem.
- PDF jako souborový vstup pro model včetně stránek s obrazovým obsahem.
- DOCX jako lokálně získaný text (bez vložených obrázků); pro vizuální obsah použij PDF.
- TXT, Markdown, CSV a JSON v UTF-8 jako text.

Výchozí limit je 4 soubory k otázce, 5 MiB na soubor a 10 MiB dohromady; limity lze měnit v Nastavení. Textové přílohy mají navíc limit 60 000 znaků
na soubor a 100 000 znaků dohromady. Před odesláním lze přílohy odebrat. Otázka může být i prázdná;
pak se doplní žádost o popis/shrnutí souborů. Automatické odeslání hlasové otázky zahrne právě vybrané přílohy.

Přílohy se ukládají do `.local/files/RRRR/MM/` pod názvem s časem UTC a náhodným ID;
[SQLite](https://sqlite.org/) obsahuje jejich původní názvy, relativní cesty, velikosti, kontrolní součty a vazby na zprávy.
Uloží se spolu s otázkou, i když odpověď později selže.
V historii je lze stáhnout kliknutím na název. Po znovuotevření rozhovoru je model dostane znovu,
pokud je původní výměna stále v používaném kontextu. Pro přílohy v jednom kontextu výchozí limit činí 20 MiB a 100 000 znaků textu; oba rozpočty lze nastavit.
Přílohy jsou součástí zálohování. Smazání zpráv nebo rozhovoru je pouze měkké a přílohy zachová; jejich živé soubory odstraní až samostatně potvrzené trvalé vyčištění. Starší zálohy zůstávají.
Export JSON/Markdown uvádí metadata a názvy příloh, ne jejich binární obsah; pro úplnou obnovu použij zálohu včetně složky `objects`.

Vybrané soubory se při odeslání zpracují podle schopností vybraného poskytovatele a modelu.
Přímé přílohy PDF podporuje ChatGPT. Chyba poskytovatele se zobrazí v rozhovoru. Není používán další placený převodní ani OCR servis.
Databáze používá aktuální schéma verze 3. Starší databázová schémata se automaticky nepřevádějí.

Ověření: `python -m unittest tests.test_time_attachments tests.test_backend`; `node tests/test_attachments.cjs`.
Formáty API: [obrazové vstupy](https://developers.openai.com/api/docs/guides/images-vision),
[souborové vstupy](https://developers.openai.com/api/docs/guides/file-inputs).

### Soubory vytvořené z odpovědi

Požádej například: **Vytvoř mi ke stažení CSV se sloupci město a počet a dvěma ukázkovými řádky.**
ChatGPT připraví obsah a aplikace jej místně uloží jako TXT, MD, CSV nebo JSON. Pod odpovědí se objeví
odkaz ke stažení; zůstane dostupný v historii i po restartu a soubor se zahrne do záloh.
Obsah souborového bloku se v bublině nahradí názvem a hlas jej nečte. Zdrojový text zůstává v uložené zprávě.
Limit jsou čtyři výstupní soubory po 1 MiB; kontroluje se název, přípona a u JSON také platnost obsahu.
Kód ani příkazy z odpovědi se nespouštějí.

Používané připojení **Sign in with ChatGPT** zatím nepodporuje nástroje Image Generation ani Code Interpreter.
Proto tato funkce negeneruje obrázky, PDF nebo DOCX ani nestahuje soubory z virtuálního prostředí ChatGPT.
Nevyžaduje další placené API. Viz [omezení připojení](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations).

## Úložiště, zálohy a správa rozhovorů

Data jsou vždy ve složce `.local` v kořeni projektu, nezávisle na pracovním adresáři při spuštění:

```text
.local/
  config.json               společné nastavení a verze
  conversations.sqlite3     rozhovory, zprávy, stavy, modely, citované zdroje, připomínky a upozornění
  connections.dpapi         přihlášení šifrované pro aktuálního uživatele Windows
  files/RRRR/MM/            vstupní přílohy a vytvořené soubory
  backups/RRRR-MM-DD.zip    posledních 7 denních snímků databáze, konfigurace a manifestu
  backups/objects/          sdílené kopie souborů podle SHA-256
  exports/                  ruční exporty JSON a Markdown
```

Společné nastavení se načítá ze serveru před spuštěním ovladačů aplikace. Původní úložiště `hlas.settings.v1` se nepoužívá; prohlížeč uchovává pouze vlastní volby zařízení.
Konfigurace se zapisuje atomicky; při poškozeném JSONu se soubor automaticky nepřepíše.
Po ruční úpravě konfigurace restartuj server. Tokeny nepatří do konfigurace ani exportů.

V části **Uložené rozhovory** se chat přepne výběrem z nabídky. Rozhovor můžeš také přejmenovat, smazat nebo exportovat jako JSON či Markdown.
**Nový rozhovor** založí další chat a předchozí ponechá v seznamu. Po restartu se obnoví naposledy vybraný chat,
bez automatického čtení starých odpovědí. Všechny klienty jedné instalace spojuje jeden aktuálně vybraný chat;
změnu aktivního chatu během odesílání z jiné karty server odmítne.

Otázka se uloží před zahájením požadavku. Rozpracovaný text se průběžně zapisuje přibližně po 0,8 s;
poslední zlomek sekundy při tvrdém pádu nemusí být zachován. Po novém startu mají rozpracované zprávy
stav `interrupted` a zobrazí se jako **NEDOKONČENO**. Přerušené a chybové výměny jsou v archivu,
ale nepřidávají se do kontextu pro model. Ukládání běží lokálně i při výpadku připojení k OpenAI.

Archiv nemá původní limit 25 výměn. Model ve výchozím nastavení dostane posledních nejvýše 24 dokončených výměn do 100 000 znaků
a aktuální otázku. Limity počtu zpráv a znaků lze měnit v **Nastavení → Konverzace, ukládání a výkon**;
kontext zachovává celé dvojice otázka/odpověď a jeho zkrácení nemaže archiv.
Starší části zůstávají uložené; při zapnuté volbě se automaticky shrnují. K dispozici je také paměť s výslovně uloženými údaji; viz níže.
Zbývající rozšíření jsou v [FUTURE_WORK.cs.md](../FUTURE_WORK.cs.md).

Po spuštění, změně nastavení a dokončení/přerušení odpovědi se aktualizuje dnešní záloha přes SQLite backup API.
Ve výchozím nastavení se uchovává posledních 7 dat, ve kterých záloha vznikla; počet lze nastavit. Tlačítko **Zálohovat nyní** ji aktualizuje ručně.
Denní ZIP obsahuje databázi, konfiguraci a seznam souborů s kontrolními součty. Samotné přílohy jsou v `backups/objects/`;
stejný obsah se uloží jen jednou a odstraní se až tehdy, když jej nepotřebuje žádná uchovávaná záloha.
**Samotný ZIP nestačí: při přenosu záloh zachovej i celou složku `objects`.**
Smazání chatu nesmaže existující exporty ani zálohy. Zálohy nejsou šifrované; obsahují rozhovory i přílohy.
Přihlášení se do záloh nekopíruje a jeho DPAPI soubor není přenositelný na libovolného uživatele/počítač.
Pro přesun celé instalace zastav server před kopírováním `.local`; u běžící SQLite databáze nekopíruj jen hlavní soubor,
protože může používat soubory `-wal` a `-shm`. Nestačí přenést jen databázi: soubory jsou samostatně.

Obnovu lze nejdříve bezpečně připravit do nového prázdného adresáře (datum nahraď názvem své zálohy):

```powershell
.\.venv\Scripts\python.exe scripts/restore_backup.py .local/backups 2026-11-05.zip .local-restored
```

Obnova ověří kontrolní součty, integritu databáze a shodu se seznamem souborů. Existující neprázdný cíl odmítne přepsat.
Pro použití obnovených dat zastav server, odlož původní `.local` a přesuň obnovený adresář na její místo.
Přihlášení není součástí zálohy; přihlas se znovu nebo zachovej svůj původní `connections.dpapi` pro stejného uživatele Windows.
Při neúspěšné obnově zvol pro další pokus nový prázdný cíl. Původní data se při obnově nemění.

Testy: `python -m unittest tests.test_storage tests.test_backend`; `node tests/test_settings_view.cjs`, `node tests/test_library.cjs`, `node tests/test_boot.cjs`.

### Souhrny a paměť

Panel nastavení obsahuje bloky **Rozhovory**, **Souhrn vybraného uloženého rozhovoru**, **Organizace témat** a **Paměti**. Souhrn vybraného rozhovoru lze obnovit a jeho zdrojové zprávy rozbalit. Jednotlivé položky paměti se spravují v **Znalosti → Paměť**.

V bloku **Rozhovory** lze nastavit pauzu pro automatické založení nového rozhovoru. Výchozí hodnota je 120 minut od poslední dokončené výměny. Nulou lze dělení vypnout. Po uplynutí pauzy vznikne nový rozhovor při dokončení další běžné odpovědi. Místní povely, nezodpovězené otázky a samotné čekání nový rozhovor nezakládají. Výběr uloženého rozhovoru podrží první běžnou otázku v něm. Také při výslovném navázání na zprávu nebo téma zůstane otázka v aktuálním rozhovoru. Nový rozhovor může dál využít relevantní témata a obsah paměti podle nastavení.

Při zapnuté organizaci témat se automatické dotazy na souhrny jednotlivých rozhovorů nahrazují tříděním a souhrny témat na pozadí. Následující popis automatických souhrnů rozhovorů platí při vypnuté organizaci témat. Ruční přegenerování starého souhrnu zůstává dostupné a používá další AI požadavek.

V **Nastavení → Souhrny a paměť** jsou dvě nezávislé volby, výchozí zapnuté:
**Používat automatické souhrny rozhovorů** a **Používat paměť napříč rozhovory**.
Vypnutí používání nesmaže uložená data. Souhrn patří jednomu rozhovoru; paměť je společná pro tuto instalaci.

Po uložení běžné odpovědi se na pozadí aktualizuje souhrn starších dokončených zpráv mimo okno kontextu,
až přibudou alespoň čtyři dosud nezahrnuté výměny. Hlas může mezitím pokračovat v přehrávání.
Nová otázka má přednost, rozpracovaná aktualizace se zruší a model dostane poslední uložený souhrn, pokud se
nepřekrývá s aktuálním oknem. Po další dokončené odpovědi se souhrn může zkusit doplnit znovu.
Automaticky se zpracuje nejvýše 16 výměn na jednu aktualizaci. Větší archiv se doplňuje postupně.
Požadavky mají omezenou velikost a dlouhé texty se rozdělí bez zahození konce.
Zadání žádá stručné body bez opakování a běžných pozdravů, cílově 1 000–1 500 znaků u delšího rozhovoru a méně u krátkého; jde o pokyn modelu, nikoli zaručenou délku. Souhrn má nejvýše 6 000 znaků, navazuje na předchozí verzi a uchovává čísla zdrojových zpráv. Přílohy ani jejich obsah se při shrnování znovu nenačítají.
Model dostává souhrn společně s posledními výměnami. Při nulovém limitu aktuálního kontextu se souhrny nepředávají ani automaticky nevytvářejí.
Zvětšení okna kontextu nesmí přidat souhrn překrývající stejné zprávy.

V přehledu je souhrn rozhovoru vybraného v **Uložených rozhovorech**, datum, použitý model a rozbalitelné původní zprávy.
**Znovu vytvořit souhrn vybraným modelem** znovu zpracuje celou starší část; i menší než čtyři výměny.
Původní zprávy zůstávají zachované. Souhrn může být nepřesný; ověřuj ho podle zdrojů.
Tvorba používá další požadavky a limity připojeného účtu. Při chybě se zachová předchozí verze a u příslušné odpovědi
se zobrazí upozornění.

Řekni nebo napiš například **Miko, zapamatuj si, mám rád astronomii**. Uloží se přesně `mám rád astronomii`,
bez odhadování modelem a bez volání LLM; potvrzení vznikne až společně s úspěšným zápisem do paměti.
Povel funguje také bez oslovení, anglicky například **Mika, remember that I like astronomy**.
Používá aktuální oslovení a jazykové profily, ignoruje velikost písmen a diakritiku a musí být na začátku otázky.
Neřeší odkazy typu „zapamatuj si tohle“: uveď celý údaj. Otázky s přílohami se zpracují běžným modelem.
Hlasový povel dál podléhá pravidlům oslovení a odesílání přepisu. Přehled **Povely** zobrazuje také ukládání do paměti podle aktuálního jazyka a nastavených prefixů. Paměť lze upravovat v přehledu. Mazat z paměti lze i povelem pro zapomenutí, viz níže.

V **Znalosti → Paměť** lze uložené texty hledat, přidávat, upravovat a mazat. U každého textu
lze změnit **Použití paměti**. Povel „zapamatuj si“ ukládá až
1 000 znaků v režimu **Automaticky, když je relevantní**. Ručně upravované texty mohou mít až 6 000
znaků a nové ručně založené položky mají výchozí režim **Jen na vyžádání**.
Zachovává datum vzniku a úpravy i odkaz na zdrojový rozhovor a číslo zprávy, pokud vznikla povelem.
Měkké smazání zdrojového chatu údaj v paměti ponechá a zdrojová zpráva bude ve Znalostech nedostupná. Vazby se odstraní při trvalém vyčištění. Rozepsané úpravy se při chybě zápisu zachovají.
Při zapnutém automatickém používání Mika místně vyhledá relevantní automatické položky
a přidá až tři nejnovější automatické položky z Paměti.
Záznamy **Jen na vyžádání** Mika prohledá, když u otázky zaškrtneš **Pro tuto otázku vyhledat v paměti
na vyžádání** a ručně ji odešleš. Volba platí pro jedno odeslání a funguje i při vypnutém automatickém
používání. Zadej konkrétní slova nebo názvy z hledaného textu. Výběr se opírá o společná slova bez
diakritiky a každé načtení má rozpočet 8 000 znaků.
Model dostává výsledek jako referenční data. Aktuální otázka a profil mají přednost. Pokud odpověď
z nalezeného záznamu něco ocituje, může se tento text v dalších otázkách objevit jako součást historie
rozhovoru. Při zapnutých modelových povelech jsou dostupné ověřované nástroje pro výslovné uložení
a zapomenutí, viz níže.

Paměť a souhrny se ukládají v SQLite a zahrnují do běžných záloh a obnovy.
Smazání z paměti neodstraní údaj z původních zpráv, souhrnů, exportů ani starších záloh.
Změna se projeví při dalším požadavku; již odeslaný kontext nelze vzít zpět.
Automatické odvozování osobních údajů ani přebírání historie běžného ChatGPT se neprovádí.
Přesné české a anglické povely k uložení a zapomenutí jsou v `data/conversation_memory.json`. V **Reakcích na události** lze pro úspěšné změny ve Znalostech nastavit jednu volitelnou reakci **Znalosti – změněno**. Povel k paměti funguje i při vypnuté reakci. Mika při zapnutém hlasovém výstupu přečte konkrétní potvrzení jednou. Při aktualizaci se samostatná nastavení reakcí na uložení a zapomenutí nahradí výchozí společnou reakcí.
Zadání pro souhrny a lokalizovaná potvrzení jsou samostatně v `data/conversation_memory.json`.

Ověření: `python -m unittest tests.test_conversation_memory tests.test_backend`, `node tests/test_conversation_memory.cjs`.

### Mapa znalostí, Paměť a projekty

Tlačítko **Znalosti** v hlavní liště otevírá záložku **Zprávy**. Další záložky obsahují
uložené rozhovory, témata, Paměť, projekty a oblíbené položky. K vybranému rozhovoru lze přejít
i tlačítkem **Podrobnosti**. Záložka **Mapa znalostí** v okně **Znalosti**
ukazuje strukturu a aktuální počty. Každá zpráva patří k jednomu rozhovoru, může být
zařazena do více témat a může sloužit jako zdroj záznamu v Paměti. Tlačítka v mapě
přepínají mezi příslušnými záložkami.
Kliknutím na název se pod položkou rozbalí její detail. Hledaný výraz a stránka výsledků
zůstávají při rozbalení i sbalení stejné. V každém seznamu je rozbalená nejvýše jedna položka.
Detail tématu ukazuje rozhovory, ze kterých čerpá,
a detail rozhovoru témata, do kterých patří jeho zprávy. Číslo u vazby je počet zpráv.

V **Paměti** je jeden ručně upravovaný souhrn a seznam jednotlivých uložených textů. Každý text
může mít vlastní název, režim použití, odkazy na další položky Znalostí a odkaz na zdrojovou
zprávu podle jejího čísla v záložce **Zprávy**. Ve Znalostech se text zobrazuje jako rozšířený Markdown.
Povel „zapamatuj si“ přidá položku přímo do Paměti. Název, text a režim jednotlivých položek můžeš
změnit v jejich detailu.

Při aktualizaci starší databáze se záznamy z vlastních seznamů převedou na samostatné texty. Jejich režimy
se zachovají. Z původních seznamů vzniknou samostatné texty s jejich souhrnem a odkazy na původní záznamy.
Na tyto texty dál míří původní připnutí a vazby z projektů.

**Projekt** má vlastní souhrn a může odkazovat na libovolný počet rozhovorů, témat a jednotlivých textů
z Paměti. Stejnou položku lze připojit k více projektům. Odpojení položky nebo smazání projektu
odstraní jen příslušné vazby. Otevření z mapy ani z projektu nemění aktivní rozhovor.

V detailu projektu i jednotlivé položky Paměti se jako autor zobrazuje ten, kdo položku naposledy
uložil. Při ručním uložení se zaznamenáš ty, při uložení povelem „zapamatuj si“ se zaznamená Mika.
Smazání projektu nebo položky Paměti i odebrání jejich vazeb v editoru vyžaduje potvrzení.

Tlačítko **Mapa znalostí** v hlavní liště otevře samostatnou prostorovou mapu s malou Mikou
v rohu. Kořen **Znalosti** má větve Paměť, Projekty a Témata s aktuálními počty položek.
Každá uložená položka těchto druhů má vlastní bublinu tvořenou automaticky ze stejného úložiště.
Kořen, větve a všechny položky jsou zobrazeny současně; potomci jsou rozprostření po kulových
plochách kolem své nadřazené bubliny. První kliknutí bublinu zvýrazní a zvolí ji jako střed rotace.
Levé tažení mapu otáčí kolem vybrané bubliny, pravé posouvá, kolečko přibližuje a oddaluje prostor
včetně bublin kolem bodu pod kurzorem. Klávesy **+/-** a povely pro přiblížení a oddálení zachovávají
polohu vybrané větve nebo položky, při výběru kořene pak střed zobrazení mapy.
Vzdálenější bubliny jsou menší a průhlednější. Písmo se mění podle velikosti
bubliny v rozsahu 0,5 až 1 rem. Kliknutím na již vybranou bublinu
se otevře aktuální detail, přehled její kategorie nebo kořenový přehled Znalostí.
Rozhovory zůstávají dostupné ve Znalostech.

Inspirací pro pohyb v prostoru a ovládání bublin byla
[ukázka v čase 1:42–1:52](https://www.youtube.com/watch?v=5EUALUloac0&t=102s).

Akce **Přidat do oblíbených** umožňuje rychlou navigaci v záložce **Oblíbené**. Dříve připnuté
položky se v ní zachovají. Odebrání z oblíbených nemění položku ani její automatickou bublinu v mapě.
Všechny znalosti, vazby a oblíbené položky se ukládají v SQLite a jsou součástí běžných záloh.

Při přechodu databáze z verze 3 na verzi 4 Mika odstraní starší tematické projektové
záznamy včetně jejich nastavení sdílení přes MCP. Existující projekty a připnuté položky
v přehledu Znalosti se zachovají. Záloha pořízená před aktualizací obsahuje původní databázi.

### Témata a hromadná správa zpráv

**Zprávy** jsou první záložka ve **Znalostech** a nabízejí fulltextové hledání po 50 zprávách na stránku. Záložka zobrazí všechny zprávy nebo jen aktuální rozhovor. Tlačítko **Zobrazit historii zpráv** v detailu rozhovoru či tématu otevře stejnou záložku s filtrem na danou položku. Živý chat načítá omezené poslední okno (nejméně 200 zpráv); starší obsah zůstává v historii. Samostatné vazby umožňují jednu zprávu v několika tématech nebo bez tématu.

U každé zprávy v historii je uveden název jejího původního rozhovoru. Procházení historie zachovává rozepsaný text i cíl odeslání.

V detailu tématu volba **Smazat téma** po potvrzení odstraní téma, jeho souhrn, vazby i odpovídající bublinu v mapě.
Zprávy zůstanou v původních rozhovorech i v ostatních tématech. Ze zpráv můžeš vytvořit nové téma
ručně. Automatická organizace může podobné téma vytvořit znovu při zpracování dalších zpráv nebo
při přepočtu historie. Smazání tématu samo nepřidává dříve zpracované zprávy do fronty.

Tlačítkem s ikonou rozbočené šipky **Navázat na tuto zprávu** vpravo v záhlaví dokončené zprávy přidáš její text jako zdroj k připravované otázce. Pod otázkou se zobrazí číslo zprávy, náhled a možnost odkaz odebrat. Otázku odešli ručně. Model dostane text vybrané zprávy i ze staršího rozhovoru mimo běžné okno kontextu. U zpráv nad 12 000 znaků dostane prvních a posledních 6 000 znaků s označením vynechaného středu. Výběr se týká jedné otázky a zahrnuje jen text zprávy. Při použití cloudového modelu se text odešle spolu s otázkou.

Checkboxy vybírají nejvýše 500 zpráv i napříč stránkami, Shift-klik blok na aktuální stránce. Po výběru lze z těchto zpráv vytvořit téma nebo v části **Přiřadit vybrané zprávy k tématům** zaškrtnout cíle hromadných akcí. V detailu existujícího tématu je možné téma přejmenovat, uzavřít, znovu otevřít nebo sloučit do jiného tématu. **Navázat na toto téma** upřednostní jeho kontext bez vynucení zařazení odboček; návaznost lze zrušit v části **Organizace témat** v historii. Ruční přiřazení jsou označená a chráněná; odvolání vrací vazbu do automatické správy. Odebrání vytváří zákaz automatického návratu do tématu. **Znovu povolit automatické zařazení** tento zákaz ruší u zaškrtnutých témat a také ruší celkové vyloučení zpráv. Samotné vyloučení lze zrušit i bez výběru tématu. Poslední hromadnou úpravu lze vrátit, pokud organizace mezitím nezměnila data.

Nabídka **Výběr** umožňuje vybrat celou aktuální stránku, invertovat výběr na této stránce nebo
zrušit výběr ze všech stránek. Nabídka **Upravit** obsahuje vytvoření tématu, vyloučení z automatického
zařazování, zrušení tohoto vyloučení a smazání vybraných zpráv.

**Automaticky zařazovat zprávy do témat** je výchozí zapnuté, při zavedení pouze pro nové zprávy. Jeden občasný dotaz na stejný vybraný model jako rozhovor třídí zprávy a shrnuje témata bez akčních nástrojů. Výchozí hodnoty: dávka 12 zpráv, zveřejnění tématu po 4 souvisejících zprávách, nejvýše 8 pokusů za den UTC a odstup alespoň 600 sekund. Počítají se jednotlivé zprávy uživatele i asistenta. Nastavení je v **Organizaci témat**; nula denních dotazů zastaví organizační volání. Při použití ChatGPT se i pomocné dotazy započítávají do využití služby. Samostatná evidence počtů neposkytuje přesný údaj o kreditech.

Vypnutí automatiky ponechá data a ruční správu. V části **Organizace témat** v historii je přepočet nezařazených i celé historie včetně starých zpráv. Vyžaduje potvrzení, zachovává ruční zásahy a běží po dávkách s průběhem a zastavením; pokračuje po restartu. Je dostupný i s vypnutou automatikou. Limity a odstup zahrnují také ruční přepočty a neúspěšné pokusy a přežijí restart. Běžná odpověď na organizaci nečeká.

Souhrny jsou omezený pracovní přehled, nikoli úplný přepis. Model dostává dávku textu, několik kandidátních témat a zdrojové výtahy; u dlouhé zprávy označený začátek a konec. Opravy a mazání zneplatní dotčené souhrny a k obnově zařadí pouze omezenou nedávnou dávku tématu, nikoli celý archiv. Souběžný výsledek nad změněnými daty se zahodí. Osobní údaje se do paměti automaticky neukládají.

**Smazat vybrané zprávy** funguje nezávisle na automatice a provádí pouze měkké mazání: nastaví `messages.deleted_at`, původní obsah, vazby a přílohy zůstanou uložené. Označené zprávy se neukazují v historii, tématech ani nových exportech, nevracejí se z hledání a neposílají se AI; jejich přílohy nejdou stáhnout ani přes původní odkaz. Dotčené souhrny se zneplatní a zastaralý výsledek organizace se zahodí. Stejně funguje smazání celého rozhovoru, který se také skryje. Osamocená otázka či odpověď po částečném smazání výměny se neposílá jako kontext rozhovoru.

Dialog vysvětluje zachování příloh. Výchozí nezaškrtnutý checkbox nabízí měkké smazání souvisejících údajů z paměti; ty se skryjí a přestanou používat. Ponechané údaje v paměti budou mít označený smazaný zdroj a při pozdějším vyčištění ztratí vazbu na zprávu. Samostatné mazání z paměti v editoru a výslovné zapomenutí touto změnou nejsou dotčené.

Tlačítko **Trvale vyčistit smazané zprávy (počet)** v části **Organizace témat** ukazuje celkový počet měkce smazaných zpráv v celé instalaci. Teprve samostatný potvrzovací dialog s počty zpráv, příloh a označených položek paměti provede jejich tvrdé odstranění z aktuální databáze a disku. Při změně rozsahu je nutné potvrzení zopakovat. Fyzicky sdílený soubor zůstane, dokud ho používá jiná zachovaná příloha. Existující zálohy a exporty se nemění. Přehled smazaných zpráv ani tlačítko obnovení nejsou součástí rozhraní; před vyčištěním lze obnovu řešit jen ručním zásahem do databáze.

Nastavení je v `.local/config.json` s výchozími hodnotami v `config.defaults.json`, zadání modelu v `data/topic_organization.json`. Testy bez skutečných AI volání: `python -m unittest tests.test_topics tests.test_topics_http`, `node tests/test_topics.cjs`. Měření větší historie: `python scripts/benchmark_topics.py`, výsledek `test-output/topics-benchmark.json`. Zbývající implementaci a ověření shrnuje následující tabulka; podrobný seznam je ve FUTURE_WORK.

### Co ještě zbývá u organizace komunikace

Stav k 11. prosinci 2026: témata, hromadné ovládání a měkké mazání s trvalým vyčištěním jsou implementované. [FUTURE_WORK.cs.md](../FUTURE_WORK.cs.md) obsahuje zbývající úkoly.

| Oblast | Aktuální stav |
| --- | --- |
| Automatické časové rozdělení na rozhovory | Po nastavitelné pauze vznikne nový uložený rozhovor. Zbývá posoudit použití rozloučení a opětovného oslovení a opravy automatických hranic. |
| Propojení aktuálního rozhovoru s historií ve Znalostech | U zpráv je vidět původní rozhovor. Historii lze filtrovat podle právě otevřeného rozhovoru a při navázání na zprávu se vrátit k rozepsané otázce. |
| Navázání na konkrétní starší zprávu | Funguje ze záložky Zprávy ve Znalostech pro jednu ručně odeslanou otázku. |
| Samostatný dočasný režim bez dlouhodobé paměti | Zbývá implementovat. |
| Hlasové a textové povely ve Znalostech | Fungují vazby mezi rozhovorem, tématem a projektem a přidání či odebrání oblíbené položky a zobrazení mapy znalostí. Slučování témat je dostupné ručně. |
| Strukturovaná rozhodnutí, otevřené otázky, původ a platnost jednotlivých tvrzení | Zatím jeden textový souhrn a pokyny pro model; samostatný datový návrh zbývá. |
| Sémantické hledání, synonyma a cílené načítání delších původních pasáží | Dnes místní fulltext a omezené výtahy; potřebu a podobu rozšíření je nutné ověřit. |
| Skutečná kvalita třídění a souhrnů, čerpání ChatGPT a vizuální kontrola rozhraní | Zbývá ověřit v reálném provozu. Automatické testy skutečný model nevolaly a vzhled nebyl ověřen v prohlížeči. |

Automatické ověření dokončené části: 118 Python testů ve vybrané sadě a všech 88 JavaScriptových testovacích souborů prošlo. Místní benchmark použil 100 000 zpráv a 10 000 položek paměti; nejde o měření celé aplikace s AI, TTS a běžným zálohováním ani o záruku její kapacity. Výsledky jsou v `test-output/topics-benchmark.json`, logy v `logs/soft-delete-*.log`. Pro načtení nové verze restartuj server a obnov stránku.

### Volně formulované místní povely přes model

Volba **Rozumět volně formulovaným místním povelům pomocí modelu rozhovoru** v nastavení modelu je výchozí zapnutá (`localCommandsLLM`). Nejprve se zkoušejí současné místní fráze. Při neshodě dostane vybraný model otázku, kontext a strukturované nástroje pro dostupné zapnuté události. Pokud má místní model Ollama přístup i k Home Assistantu, probíhá první výběr ze společné nabídky v samostatném kroku. Například „už se přestaň vrtět“ může vybrat zastavení tance, zatímco otázka „proč lidé tancují?“ má dostat běžnou odpověď. Při nejasném záměru nebo cíli se má model doptat.

Nabídka se při každé otázce sestavuje přímo z definic událostí, bez samostatného seznamu povolených akcí. V **Reakcích na události** má každá položka přepínač **Povolit modelu vyvolat tuto událost** (`modelCallable`) a upravitelný **Význam události pro model (anglicky)** (`modelDescription`). Výchozí hodnoty zpřístupňují uživatelské povely, včetně fotoaparátu, opakování odpovědi a zastavení řeči; automatické události jako nečinnost, čekání, mluvení, chyba nebo zamítnutí jsou pro model vypnuté. Událost musí být také zapnutá, mít alespoň jednu frázi v komunikačním jazyce a dostupnou obsluhu ve stránce odesílající otázku. Fráze jsou pro model příklady, takže může použít i významově shodnou obměnu. U vlastní události se při prázdném popisu použije její název. Starší definice převezmou chybějící modelová pole z distribučních výchozích hodnot podle systémové funkce; explicitní vypnutí, prázdné popisy a vlastní nastavení zůstávají zachované. Model vrací skutečný identifikátor, nikoli text povelu k opětovnému porovnání; server ověřuje identifikátor, argumenty a aktuální dostupnost.

U změn ve Znalostech včetně uložení do paměti a zapomenutí určuje text potvrzení výsledek operace. Ostatní místní akce používají odpovědi své události.

Model může výslovně požadovaný údaj formulovat stručněji nástrojem pro uložení do paměti. Přesný místní povel pro uložení dál zapisuje doslovný text. **Miko, zapomeň, mám rád astronomii** odstraní z místní paměti jediný přesně odpovídající text bez rozlišení velikosti písmen a diakritiky. Při jiné formulaci nebo překlepu může model vybrat významově odpovídající ID. Má-li více možných cílů, má se zeptat.

V běžném hlasovém nebo textovém dotazu lze přiřadit jeden rozhovor k tématu nebo projektu a jedno téma k projektu. Například „Miko, k tématu Pohyb avatara přidej aktuální rozhovor“ a „Miko, přiřaď téma Pohyb avatara k projektu Mika“. Vazba celého rozhovoru a tématu se ukáže v obou detailech ve Znalostech, kde ji lze také odebrat. Přiřazení jednotlivých zpráv se při tom nemění.

Povelem „Přidej téma Pohyb avatara do oblíbených“ lze uložit existující rozhovor, jednotlivý text z Paměti, projekt nebo téma mezi oblíbené. Povel „Ukaž téma Pohyb avatara“ zaměří jeho automatickou bublinu v mapě znalostí. Při nejednoznačnosti nebo chybějící shodě Mika požádá o upřesnění. Tyto volné povely vyžadují zapnuté místní povely přes model a model s podporou nástrojů.

Pro výběr údaje k zapomenutí se při zapnutém používání paměti může modelu předat omezený výběr nejvýše 23 kandidátních a nedávných textů z paměti po 1 000 znacích. To je navíc k běžnému výběru relevantního obsahu paměti. Při vypnutém používání paměti se katalog nepředává a modelový nástroj pro zapomenutí není dostupný; přesné místní zapomenutí a ruční správa fungují dál. Zapomenutí nemaže původní zprávy, souhrny, exporty ani zálohy a stejné údaje mohou zůstat v kontextu aktuálního chatu.

Změny paměti a text potvrzení se zapisují společně v jedné transakci. Hudbu a naslouchání provede pouze stránka, která otázku odeslala; server čeká na její potvrzení. Jednorázové převzetí brání opakování při pollingu a přerušení ruší dosud neprovedenou akci. Již zahájenou operaci nelze přerušením vzít zpět. Při chybě, zamítnutí či chybějícím potvrzení nevznikne úspěšná výměna a akce se automaticky neopakuje. Po úspěchu se přehraje nastavená reakce. U změn ve Znalostech se konkrétní potvrzení přečte jednou, je-li hlasový výstup zapnutý.

Jedna modelová odpověď může vybrat nejvýše jednu místní akci; současnou směs místních akcí a nástrojů Home Assistanta server odmítne před provedením této dávky. Pro běžné otázky není další síťové rozhodovací kolo; nabídka nástrojů však zvětšuje vstup. Výslovně finální text se streamuje, neurčené průběžné komentáře se zadrží do ověření dokončené odpovědi. Home Assistant a tvorba souhrnů mohou dál vyžadovat vlastní požadavky. Přístup ke zvukovým zdrojům podléhá oprávněním prohlížeče. Pokud vybraný model nástroje nepodporuje, vypni tuto volbu; přesné místní povely zůstanou funkční. Významy systémových akcí a pokyny modelu jsou v `data/local_tools.json`, vlastní názvy a fráze zůstávají v konfiguraci událostí.

Ověření: `python -m unittest tests.test_local_tools tests.test_backend tests.test_event_reactions`; `node tests/test_chat_frontend.cjs`, `node tests/test_event_reactions.mjs`. Testy používají simulovaný model a prohlížeč; skutečná spolehlivost volných formulací a prodleva vyžadují ověření při používání.
