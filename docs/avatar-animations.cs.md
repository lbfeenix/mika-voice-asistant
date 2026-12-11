# Animace a stavy avatara

[Přehled dokumentace](../README.cs.md)

## Testovací animace a automatická gesta

V **Nastavení → Avatar - animace** je **Knihovna animací · VRMA**.
Nahoře jsou vestavěná gesta s automatickým prefixem **System - **, pod odděleným
nadpisem nahrané animace s vlastními názvy. Ikony slouží k přehrání a stažení;
smazat lze pouze nahrané animace. Kliknutí na název rozbalí editor názvu,
popisu a vlastností přehrávání. Události a spouštěcí fráze patří do **Reakcí na události**.

Katalog obsahuje také **Pozdrav oběma rukama** (2,6 s, mávání s úsměvem) a
**Vysvětlování levou rukou** (4,4 s). Dosavadní vysvětlování je označeno
**Vysvětlování pravou rukou**; vlastní přejmenované názvy zůstávají zachované.
Nové animace začínají bez přiřazených událostí.

Vestavěné animace používají stejný plánovač a losování jako vlastní VRMA.
Výchozí pozdrav pravou rukou patří k oslovení, levá ruka k dokončení otázky
a ukončovací frázi. Zamyšlení a vysvětlování převezmou dřívější volbu
**Automatická gesta při čekání a mluvení**; ostatní začínají bez událostí.
Každé přiřazení lze změnit či vypnout. Vestavěné minimum opakování je 0 s,
u nahraných souborů 30 s. **Obnovit výchozí vlastnosti animací** vedle tlačítek pro návrat do klidu a test pohybů
obnoví vlastnosti všech systémových animací najednou, včetně intenzit a názvů.
Nahrané animace se nemění. Pravidla vestavěných jsou v `.local/config.json`
(`systemAnimationRules`), pravidla nahraných v SQLite; obě jsou součástí záloh.

**Návrat do klidu** zruší test; mrkání a pohyb úst zůstávají aktivní.
Každá systémová animace má v rozbaleném nastavení vlastní intenzitu 50, 100, 150
nebo 200 %, použitou při přehrání i exportu. Dosavadní společná hodnota se zachová
u dosud neupravených gest; obnovení výchozího nastavení vrací 100 %. Nahrané animace
mají intenzitu uloženou v souboru. Proporce modelu mohou vyžadovat úpravy.

Ruce mají v klidu, gestech i při tanci uvolněnou výchozí pózu: lehce pokrčené klouby prstů, postupně více
směrem k malíčku, a palec přivřený směrem do dlaně s lehce ohnutými klouby. Při pozdravu se ruka více otevře, ale zachová měkké pokrčení.
Chybějící kosti prstů jsou podporované. Vlastní pohyby prstů v importované VRMA mají před touto základní pózou přednost;
exporty systémových animací zahrnují uvolněné prsty. `node tests/test_avatar_hands.mjs` ověřuje geometrii prstů skutečného modelu.

## Blender: export a import VRMA

Každá vestavěná animace má v seznamu vpravo ikonu pro stažení VRMA.
Ikona přehrání gesto spustí; kliknutí na název otevře nastavení. Exportuje se samostatná humanoidní
kostra s animací při 30 snímcích za sekundu a intenzitě dané systémové animace, bez modelu,
textur, klidového pohupování, pružných vlasů, mimiky a artikulace. Export živou
postavu nijak nemění. Název souboru je například `mika-bow.vrma`.

První ověření v [Blenderu](https://github.com/blender/blender) s aktuálním doplňkem [VRM format](https://github.com/saturday06/VRM-Addon-for-Blender):

1. **File → Import → VRM (.vrm)**: otevři svoji postavu (pro tento postup VRM 1.0).
2. Nastav snímkovou frekvenci scény na **30 fps**.
3. Vyber kostru postavy a **File → Import → VRM Animation (.vrma)**: načti export.
4. Přehraj animaci na časové ose; před první úpravou je vhodné vyzkoušet přenos beze změn.
5. Pro úklonu o délce 3,6 s odpovídá rozsah **1–109** při 30 fps. Rozsah nastav podle skutečných klíčových snímků v Action Editoru.
6. **File → Export → VRM Animation (.vrma)**: ulož animaci do nového souboru.
7. V aplikaci použij **Nahrát animace** a u nahrané animace **Přehrát**.

Knihovna podporuje nahrání, přehrání, stažení a smazání souborů. Animace zůstávají
místně jako soubory v `.local/files/`, metadata jsou v SQLite `avatar_animations`;
jsou zahrnuté do běžných záloh a obnovy. Nejvýše 100 souborů, každý do 10 MiB.
Přehrává se první klip délky do 300 s, s přizpůsobením humanoidní kostře avatara.
Importované pohyby mají vlastní intenzitu uloženou v souboru. Během přehrávání se
pozastaví automatická gesta. Klidové pohupování běží dál jako základ pro plynulé
půlsekundové prolnutí do VRMA i zpět; uvnitř klipu mají přednost jeho animované kosti.
Položka **Návrat do klidu**, ruční gesto, oslovení nebo změna postavy VRMA zastaví.

Načítají se pohyby humanoidních kostí a svislý pohyb pánve. Vodorovný přesun
postavy, rotace čelistní/okulárních kostí, mimika a Look At z VRMA se nepřebírají,
aby přehrávání nenarušovalo artikulaci a vlastní výrazy asistenta. Uložené animace jsou
binární, samostatné VRMA 1.0 bez externích odkazů, modelů či textur. Chování závisí
i na proporcích postavy. Vestavěné gesto může import nahradit podle přiřazených situačních událostí níže.

Stejným tlačítkem lze nahrát binární i textový (ASCII) soubor `.fbx` s kostrou Mixamo do 32 MiB.
Mika lokálně přiřadí pojmenované kosti a uloží první klip jako binární VRMA do 10 MiB.
Převedou se rotace včetně prstů a svislý pohyb pánve. Přibalený model ani textury se neukládají.
Klip lze přehrát na jiném avatarovi, přiřadit k události nebo stáhnout jako `.vrma`.
Převod ověřuje `node tests/test_avatar_fbx.mjs`.

Textové exporty `.vrma` z [VRM Pose Maker](https://marmooo.github.io/vrm-pose-maker/) lze nahrát
stejným tlačítkem. Před nahráním vyber stejného avatara, kterého jsi použil v editoru.
Mika doplní chybějící scénu a výchozí kostru z načteného avatara a uloží samostatnou binární VRMA;
časování a data pohybu zachová. Další přehrání ani stažení už původní textový export nepotřebují.
Platí stejné limity i omezení přehrávání uvedené výše; vzhled pohybu ověř přehráním na původní postavě.
Převod ověřuje `node tests/test_avatar_pose_maker.mjs`.

Stejný výběr souborů přijímá také `.vroidpose` z VRoid Studia. Póza se převede na sekundový
statický klip s rotacemi humanoidních kostí a polohou pánve, doplní se kostrou načteného avatara
a uloží se jako binární `.vrma`, kterou lze stáhnout a dále upravovat. Nejde o trvale držený stav.
Pokud soubor obsahuje výchozí výšku pánve odvozenou z dat editoru, přesun se přizpůsobí výšce
načteného avatara a zachová se přitom například přikrčení.
Gesta rukou Natural, Grip, Open, Good, V, Gao a Index včetně jejich intenzity se převádějí přibližně;
jejich upravitelné definice jsou ve `web/vroid-hand-presets.json`. Pomocné ovladače editoru se nepřebírají.
Nepodporované pojmenované gesto ruky import odmítne s vysvětlením.
Převod ověřuje `node tests/test_avatar_vroid_pose.mjs`.
Rotace i poloha pánve se převádějí z orientace VRoid/VRM 0 do jednotných os VRMA/VRM 1;
přehrávač pak řeší verzi cílového avatara. Pózy nahrané před opravou těchto os je potřeba
znovu importovat z původních `.vroidpose`, protože knihovna už obsahuje převedené binární soubory.

Ověření: `node tests/test_avatar_vrma.mjs`, `node tests/test_avatar_vrma_ui.mjs`,
`python -m unittest tests.test_animation_library`. Volitelný skutečný test Blenderu:
po prvním JS testu spusť Blender s `--background --factory-startup --python-exit-code 1
--python scripts/check_blender_vrma.py`, potom `node scripts/check_vrma_roundtrip.mjs`.
Test používá dodanou ukázkovou postavu a soubory pouze v ignorované složce `test-output/vrma/`.
Nastavení Blenderu ani otevřený uživatelský projekt neukládá.


Při úkloně se běžné idle pohupování plynule zeslabí na 50 %. U importovaných VRMA
se stejná 50% vrstva pohybu trupu a hlavy přidává kolem přehrávané pózy i během
výdrží; začátek a konec se plynule prolínají s plným idle. Vypnutí klidových pohybů
vypne i tuto vrstvu. Export VRMA dál obsahuje pouze vlastní gesto bez idle.


Při importu se chybějící `specVersion` doplní na `1.0` až po kontrole struktury; výslovně uvedené nepodporované verze se stále odmítají.

## Náhodné a situační VRMA animace

Přiřazení patří výhradně do **Reakcí na události**. Systémové události zahrnují nečinnost, čekání na odpověď, mluvení, dokončení hlasové otázky a taneční animace při hudbě. Volba **Povolit plánované animace událostí** řídí automatické plánování; výslovné povely a náhledy jsou nezávislé. Rozsah intervalu nečinnosti dál určuje prodlevy mezi náhodnými animacemi a tanečními klipy. Odstup konkrétní události nastavuj u ní.

Plánovač respektuje aktivní rozhovor, ruční přehrávání, nahrávání, dostupnost avatara a načítání animací. Během hlasové reakce se nespouštějí vedlejší náhodná gesta. Nahrané taneční klipy potřebují BPM ve svých vlastnostech a přiřazení k události **Taneční animace při hudbě**. Tolerance BPM a rytmický pohyb zůstávají v nastavení hudby. Změna vlastností animace nemění její přiřazení k událostem.

## Stavy postavy

**Nastavení → Stavy** obsahuje zpočátku prázdnou upravitelnou knihovnu. Libovolný stav lze přidat, přejmenovat nebo odebrat; aplikace nemá žádné konkrétní stavy zabudované v kódu. Každý stav vybírá volitelnou úvodní animaci, animaci trvání (smyčku nebo drženou jednosnímkovou pózu), ukončovací animaci, spouštěcí a ukončovací události z Reakcí na události a dva nezávislé přepínače: vypnutí průpovídek a vypnutí idle pohybů (průběžných klidových pohybů i plánovaných idle událostí). Odkazy na události používají stabilní ID definic; chybějící události nebo animace zůstávají viditelné, aby šlo přiřazení opravit nebo zrušit. Událost může spouštět jen jeden stav a nemůže stejný stav zároveň spouštět i ukončovat.

Aktivní je vždy jeden stav. Spouštěcí událost nahradí aktuální stav; ukončovací událost vrátí Miku do běžného chování. Opětovné spuštění stejného stavu jeho animaci nerestartuje. Dočasné reakce, řeč, ruční animace a tanec mají přednost před animací stavu, která potom pokračuje. Vypnutí průpovídek se týká automatických průpovídek, nikoli rozhovoru nebo odpovědí na události. Definice se ukládají do `.local/config.json` pod `companionStates`, s prázdnou distribuční výchozí hodnotou v `config.defaults.json`. Aktivní stav je dočasný a při obnovení stránky se vymaže. Změny se ukládají automaticky; odebrání nebo změna aktivní definice se ihned projeví v chování. Náhled události aktivní stav nikdy nemění.

Úvodní a ukončovací klipy se přehrají jednou. Pokud nejsou vybrané, použije se **Úvodní přechod (sekundy)** nebo **Ukončovací přechod (sekundy)** v rozsahu 0–60 s, výchozí 1 s; nula znamená okamžitou změnu. Čas se uchová i při zvolené animaci, ale pole je tehdy neaktivní. Při nahrazení stavu se nejprve dokončí výstup původního stavu a potom vstup nového. Mezi klipy se drží závěrečný snímek, včetně výšky pánve. Přerušení prioritní činností zruší rozběhnutý přechod; potom se obnoví animace trvání bez opakování úvodu. Chybějící nebo nečitelný vstupní či výstupní klip použije náhradní čas přechodu. Prolínání neřeší IK, kolize ani kontakt se zemí.

Distribuční definice stavů patří do `web/assets/states/catalog.json` pod pole `states`; katalog je zatím prázdný. Používají stejná pole jako uživatelské stavy a ID s prefixem `builtin-`. Jejich animace patří do katalogu `web/assets/animations/catalog.json`, na který stav odkazuje pomocí ID. Katalog stavů se použije pouze bez explicitní uživatelské knihovny `values.companionStates`. První úprava uloží celou knihovnu jako uživatelskou verzi; úpravy i odebrání položek, včetně prázdného seznamu, zůstanou zachované při aktualizaci distribučního katalogu. Starší definice bez nových polí zůstávají platné. Příklad položky katalogu (ID animací nahraď skutečnými):

```json
{
  "id": "builtin-sitting",
  "name": "Sitting",
  "entryAnimation": "builtin-sit-down",
  "animation": "builtin-sitting-pose",
  "exitAnimation": "builtin-stand-up",
  "entryDuration": 2,
  "exitDuration": 2,
  "startEvents": [],
  "endEvents": [],
  "disableRemarks": false,
  "disableIdle": true
}
```

## Spouštění animací dvojklikem

Dvojklik nastavuj u události v **Reakcích na události → Oblasti dvojkliku**, nikoli u animace. K události přiřaď animace a případně vlastní repliku. „Celý avatar“ nezahrnuje pozadí; skupiny hlavy a trupu zahrnují odpovídající dílčí oblasti. Z více odpovídajících událostí se zvolí jedna, aby se reakce nezdvojovaly.

## Test dvojkliku na postavu

Dvojklik levým tlačítkem na avatara doplní překryvnou bublinu vlevo dole přes avatara o poslední
zásah: **vlasy**, **obličej** (případně obecná **hlava**), **hrudník**, **břicho**, **záda**, **zadek**, případně **ocas**, **levá/pravá ruka**, **levá/pravá noha** nebo **mimo**.
Strany odpovídají tělu postavy, nikoli levé a pravé straně monitoru. Výsledek
zůstane do dalšího dvojkliku nebo výměny modelu. Výsledek je viditelný přímo přes avatara i při zavřeném Nastavení.

Vlasy a obličej se rozlišují podle materiálu zasaženého trojúhelníku nebo názvu
části modelu (např. VRoid Hair, Face, Eye). Pokud tyto údaje nejsou jednoznačné,
zůstává označení hlava. Nejde o univerzální sémantické rozpoznání všech modelů.

Záda se rozlišují od hrudníku a břicha podle zadní strany trupu. Zadek zůstává
samostatnou zadní oblastí kolem pánve. Rozlišení vychází z orientace postavy, nikoli
podle směru obrazovky. Ocas se hledá podle názvů materiálů, částí modelu nebo
kostí (např. Tail či 尻尾). Funguje i pro společný skinned mesh, pokud zasažené
místo ovládají rozpoznatelné ocasní kosti. Ponytail, pigtail či twin-tail účesy
a části kabátu se jako ocas nerozpoznávají podle jejich názvu. Bez těchto vodítek
nelze ocas univerzálně odlišit od doplňků a zůstane běžné přiřazení části těla.

Zásah používá skutečné trojúhelníky modelu včetně deformace kostrou; oblast se
určuje přednostně z vah kostí v místě zásahu, jinak podle připojení ke kosti
nebo nejbližší části kostry. Trup se dále dělí podle místa zásahu vůči hrudní kosti
a aktuální ose trupu, takže dělení funguje i při natočení či předklonu. U vlasů, doplňků a volného oblečení jde o přibližné
přiřazení; průhledné otvory uvnitř textury se neposuzují po jednotlivých pixelech.
Tažení pro otáčení nebo posun se nepovažuje za dvojklik. Jednoduchý klik
zatím neprovádí žádnou další akci.

## Sledování kamery

V **Nastavení → Avatar - animace** je volba **Sledovat kameru očima a hlavou**,
výchozí vypnutá. Model plynule udržuje pohled ke kameře scény při mírném otáčení
pohledu; hlava s krkem mají omezený rozsah (celkem přibližně 32° vodorovně
a 14° svisle). Při pohledu zezadu se hlava nekroutí za kamerou.
Gesta hlavy a nahrané VRMA mají přednost před natáčením hlavy; oči mohou sledovat
dál. Vypnutí vrátí pohled do neutrálního směru a hlavu plynule do běžné pózy.

Oči používají nativní VRM Look At včetně kostí nebo výrazů podle modelu. Pokud
jej model nemá, funguje jen otáčení hlavy. Volba se ukládá na serveru nezávisle
na klidových pohybech, automatických gestech, mimice a artikulaci. Kamera scény
je místem pozorovatele; funkce nezjišťuje skutečnou polohu člověka.

## Hlasové povely animací

Povel nastavuj u události v **Reakcích na události**. Výchozí vlastní události zahrnují úklonu, přikývnutí a zamávání. Jedné události lze přiřadit více animací. Řekni například **Miko ukloň se**; do fráze napiš pouze **ukloň se**. Start a konec rozhovoru přijímají obě pořadí oslovení a fráze. Mimo otevřený hlasový rozhovor neoslovená řeč vlastní událost nespustí. Uvnitř něj fungují přesné povely i bez oslovení. Povel zmíněný uprostřed otázky vlastní událost nespustí. Porovnání je místní bez LLM a ignoruje velikost písmen, diakritiku a interpunkci. Omezená oprava jedné hláskové chyby po výslovném oslovení dál vyžaduje jednoznačnou shodu.

Seznam animací obsahuje názvy, popisy, intenzitu vestavěných gest, BPM nahraných klipů, počet opakování a korekci výšky. Tyto vlastnosti používají ruční přehrání i události. Počet opakování 1–20 přehraje celé cykly za sebou. **Korekce výšky (cm)** přijímá −100 až +100 cm nebo prázdné pole bez korekce. Po skončení pohybu plynule zmizí a nemění soubor ani klidovou polohu avatara. Zastavení nahrané animace tlačítkem přejde plynule zpět do nečinnosti.

## Kde hledat bezplatné animace

Uživatelem doporučený zdroj (poznámka z 6. listopadu 2026):
[BOOTH – 3D Motion & Animation zdarma](https://booth.pm/en/browse/3D%20Motion%20&%20Animation?max_price=0&q=vrma).
[BOOTH – Yatsuhashi Maron's shop](https://maronvtuber.booth.pm/items).
[Mixamo Animations](https://www.mixamo.com/#/?page=1&type=Motion%2CMotionPack).
[VRM Pose Maker](https://marmooo.github.io/vrm-pose-maker/).
[VRM Pose Maker documentation](https://github.com/marmooo/vrm-pose-maker#file-formats).

Stažené soubory VRMA importuj přímo do aplikace. Chybějící `specVersion` se po kontrole
struktury automaticky doplní na `1.0`; převod přes Blender kvůli této chybě není potřeba.
Přímý import původní animace TikTok_Dance Motion37 byl ověřen i uživatelem.
Ostatní kontroly formátu a limity importu zůstávají v platnosti; nejde o záruku
kompatibility všech položek v uvedené kategorii. U každé animace zkontroluj podmínky použití autora.
