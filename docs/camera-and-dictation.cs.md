# Kamera, přítomnost a diktování

[Přehled dokumentace](../README.cs.md)

## Přítomnost před kamerou

Jednorázově spusť `npm ci` a `npm run setup:camera`. Druhý příkaz připraví připnutý
runtime [MediaPipe](https://github.com/google-ai-edge/mediapipe) a modely [EfficientDet-Lite0](https://developers.google.com/edge/mediapipe/solutions/vision/object_detector#models) a [BlazeFace](https://developers.google.com/edge/mediapipe/solutions/vision/face_detector#models) z oficiálního úložiště Google, ověří SHA-256
a uloží je do ignorovaného `web/vendor/camera/`. Za běhu se nic nestahuje z internetu.
Detekce používá běžný obrazový vstup kamery, nikoli interní sledování nebo PTZ rozhraní PIXY.

V panelu **Kamera** zapni **Místní detekci člověka**, povol přístup
prohlížeči a případně vyber kameru. Náhled i vyhodnocení běží místně bez ukládání
nebo odesílání snímků. Snímky vyhodnocuje pracovní vlákno prohlížeče přibližně jednou za sekundu.
Výchozí potvrzení přítomnosti trvá 3 sekundy, nepřítomnosti 10 sekund. Obě prodlevy i práh jistoty lze změnit.
Detekce nerozpoznává totožnost
a člověk mimo záběr nemusí být pryč od počítače.

Systémové funkce **Člověk před kamerou** (`person-present`) a **Nikdo před kamerou**
(`person-absent`) mají běžné reakce s vlastními animacemi, replikami a odstupem opakování.
Výchozí přiřazení jsou tichá a bez animací. Pokud máš vlastní uložený seznam událostí,
zůstává zachovaný: přidej položku v **Reakcích na události** a vyber příslušnou systémovou funkci.
První potvrzený člověk spustí přítomnost; úvodní prázdný záběr nespustí odchod.
Krátké výpadky nevytvářejí přechody. Nedostupná, zastavená nebo zamrzlá kamera znamená
neznámý stav, nikoli odchod. Po obnovení se stejný potvrzený stav neopakuje.

Při skrytí stránky, úspoře prostředků nebo vypnutí detekce se kamera i pracovní vlákno
uvolní. Při návratu na stránku se zapnutá detekce obnoví. Zapnuté reakce na příchod
a odchod používají společné přehrávání událostí: nová reakce přeruší předchozí reakci
včetně tanečního klipu. Platí běžná pravidla hlasového přehrávání; samotná detekce
nepřerušuje generování odpovědi ani nevynucuje zastavení běžné mluvené odpovědi.
Přechody animací používají stávající plynulé prolínání.
Při zamítnutí oprávnění či odpojení kamery použij po nápravě **Zkusit kameru znovu**.
Souběžný přístup jiné aplikace závisí na ovladači kamery. Uživatel 18. listopadu 2026
potvrdil, že detekce příchodu i odchodu s kamerou EMEET PIXY fungovala i za zhoršených podmínek.
Pozdrav můžeš nastavit jako reakci na událost **Člověk před kamerou**.

## Pohled podle polohy hlavy

V panelu **Kamera** zapni **Pohled podle polohy hlavy** a při spuštění se dívej na obrazovku
ze své obvyklé polohy. První spolehlivě zachycený obličej určí střed. Když se potom nakloníš
doleva nebo doprava, uvidíš 3D avatara trochu ze strany. Při zvednutí hlavy se pohled zvedne
nad avatara a při snížení hlavy se na něj díváš více zespodu. Při krátkém výpadku detekce drží
Mika poslední úhel až 400 ms. Při delším výpadku nebo vypnutí volby se pohled plynule
vrátí k úhlu nastavenému myší. Tímto pohybem se uložený úhel nemění.

Při běžném sledování i při řízení motorů fyzické PIXY bere Mika pro každý směr prostřední
hodnotu ze tří posledních měření. Drobné odchylky kolem ustáleného pohledu ignoruje,
aby se celá postava při pohledu zpředu nechvěla nahoru a dolů. Souvislý pohyb se tak
obvykle projeví o jedno měření později. U PIXY se nejdřív započítá natočení kamery,
takže se vyhlazuje až výsledný pohled na Miku.

Střed můžeš znovu nastavit tlačítkem **Zkusit kameru znovu**. Náhled má šířku až 480 px
a tenkým zeleným rámečkem ukazuje polohu obličeje z posledního vyhodnocení. Při ztrátě
detekce rámeček zmizí hned, i když avatar ještě krátce drží poslední úhel.
Pod náhledem je odchylka obličeje od geometrického středu obrazu. Hodnota X je v
procentech šířky obrazu a Y v procentech výšky. Kladné hodnoty znamenají pohyb doprava
a nahoru z tvého pohledu. U živého náhledu PIXY je pod ní vodorovný úhel (Pan) a svislý
úhel (Tilt) ve stupních přímo z ovladače. Další řádek ukazuje rozdíl vůči uložené nule.
Při vestavěném sledování se na některých PIXY hodnoty ovladače nemění ani při viditelném
pohybu motorů.

Pole **Síla natočení (%)** mění velikost natočení při stejném posunu hlavy. Výchozích
50 % odpovídá maximálně 7,5° na každou stranu. Při 100 % je maximum 15°, při 200 % je
30° a při 0 % se pohled podle hlavy nenatáčí. Nastavení se uplatní hned.
Volby **Invertovat osu X avatara** a **Invertovat osu Y avatara** obracejí vodorovný
a svislý směr pohledu na avatara v obou režimech sledování.

Volba je ve výchozím stavu vypnutá. Funguje samostatně i souběžně s detekcí přítomnosti.
Obě funkce používají stejnou vybranou kameru a snímky zpracovávají místně. Při více tvářích
se pohled vrací ke středu, dokud v záběru znovu nezůstane jeden obličej. V existující
instalaci nejdřív znovu spusť `npm run setup:camera`, aby se doplnil model pro sledování obličeje.

## Ovládání EMEET PIXY ve Windows

U připojené kabelové EMEET PIXY (USB `328F:00C0`) se v panelu **Kamera** zobrazí část
**EMEET PIXY**. Posuvník **Zoom kamery (%)** nastavuje 100–150 %. Hodnota 100 % dává
nejširší záběr. Mika hodnotu uloží a obnovuje ji, dokud používá obraz z PIXY.

Vyber fyzickou **EMEET PIXY** a posaď se do obvyklé polohy. Klikni na **Najdi mě**.
Mika vypne průběžné sledování, převezme motory přes Windows UVC a až 12 sekund hledá
jeden obličej. Pohybuje kamerou i tehdy, když v záběru zatím nikdo není a přicházejí
čerstvé snímky. Jakmile obličej vystředí, zastaví a zobrazí **Obličej je uprostřed**.
Pak můžeš kliknout na **Uložit aktuální natočení jako nulu**. Nastavení se uloží i pro
další spuštění Miky. Pokud hledání skončí bez vystředění, uložená nula se nepřepíše.

Průběžné sledování spustíš volbou **Sledovat hlavu motory PIXY**. Cílem obou os je vždy
geometrický střed obrazu. Pro pohled na avatara Mika používá natočení vůči uložené nule.
Úhel z ovladače kombinuje s polohou obličeje. I během otáčení může avatar zareagovat,
pokud změnu polohy obličeje v obraze nelze vysvětlit pohybem kamery. Při ztrátě obličeje
nebo dočasném výpadku čtení úhlu drží poslední pohled. Z jednoho čerstvého snímku
po ustálení Mika vypočítá cílové natočení
pro obě osy a pošle ho kameře najednou. Odchylku menší než 2° na dané ose nekoriguje.
V klidu Mika kontroluje režim, polohu a zoom kamery jednou za minutu. Změny provedené
v jiné aplikaci proto může zaznamenat až po minutě. Při zobrazení ovládání kamery
ověřuje stav přibližně každé dvě sekundy. Před pohybem po delší pauze a před uložením nuly
načte polohu znovu. Po každém povelu získá aktuální úhly přímo z odpovědi.
Pokud živý obraz zůstane po ztrátě obličeje 300 ms bez detekce, PIXY krátce zkusí
poslední směr. Když směr nelze
určit, prohlédne obě strany posledního záběru. Jakmile obličej najde, pokračuje ve
sledování. Jinak se posune směrem k nastavenému středu a počká. Při zamrzlém obrazu
nebo více tvářích se hledání nespustí.
Při motorickém sledování má pohled na avatara při 100 % rozsah do 45° vodorovně a do
15° svisle. Při 200 % je rozsah do 90° vodorovně a do 30° svisle. Směr motorů určuje
odchylka obličeje od středu obrazu.
Pro přímé řízení motorů vyber fyzický vstup. S virtuální kamerou EMEET Studio se používá vestavěné
sledování PIXY a Mika odhaduje otočení z obrazu. Po aktualizaci restartuj server Miky
a obnov stránku.

Sledování motory funguje i při vypnutém **Pohledu podle polohy hlavy**. Při skryté stránce
nebo úspoře prostředků Mika uvolní svůj přístup k videu. Režim se přepíná přes USB HID.
[Popis protokolu emeet-pixyd](https://emeet-pixyd.lars.software/architecture/hid-protocol/)

## Doplnit: společné okno pro diktování a fotoaparát

Pod polem pro zprávu je nabídka **Doplnit ▾** s položkami
**Diktování** a **Fotoaparát**. Obě otevírají stejné pracovní okno. Výběrem **Nástroj**
nebo příslušným hlasovým povelem lze mezi nástroji přepínat; dokud je okno otevřené,
zachová se rozepsaný diktát i hotová fotografie. Po zavření okna začne další diktát prázdný.
Nové nástroje mohou převzít stejné společné ovládání a přidat vlastní akce.

**Diktování** používá místní STT. Rozpoznanou řeč připojuje do upravitelného textového
pole, neposílá ji do LLM a automaticky ji nepředčítá. Ruční opravy a běžný výběr textu
zůstávají dostupné. **Pozastavit diktování** zastaví zápis, ale ponechá hlasové povely
pro pokračování. **Nový diktát** vyprázdní text; **Vrátit poslední změnu** vrátí poslední
rozpoznaný úsek, ruční změnu nebo vyprázdnění. **Přečíst text** využije dostupné TTS;
během předčítání se řeč nezapisuje a po skončení se obnoví předchozí stav diktování.
Bez TTS funguje diktování i kopírování, bez STT lze text upravovat ručně a používat tlačítka.
Pro hlasové diktování zapni naslouchání tlačítkem mikrofonu v horní liště.

**Fotoaparát** otevře živý náhled z kamery vybrané v nastavení přítomnosti; při prázdném
výběru použije výchozí kameru. **Vyfotit** pořídí JPEG a zobrazí hotový snímek. Okno
zůstane otevřené a fotografie se zatím nepřikládá ani neodesílá. **Přefotit** obnoví živý
náhled; původní fotografie zůstane zachovaná do pořízení nové nebo zavření okna. Kamera
se po pořízení snímku, přepnutí nástroje nebo zavření uvolní, pokud ji nepotřebuje detekce
přítomnosti. Focení funguje i při vypnuté detekci.

Společná tlačítka a výchozí povely (použije se nastavené oslovení a komunikační jazyk):

| Akce | Povel | Výsledek |
| --- | --- | --- |
| Kopírovat | „Miko, zkopíruj to“ | Celý diktát jako text nebo hotová fotografie jako obrázek PNG do schránky. |
| Pokračovat v diktování | „Miko, pokračuj v diktování“ | Obnovení zápisu do diktátu. |
| Povely | „Miko, jaké jsou tady povely“ | Přehled upravených povelů pro aktuální nástroj. |
| Pozastavit diktování | „Miko, pozastav diktování“ | Zastavení zápisu při zachování ovládacích povelů. |
| Přečíst text | „Miko, přečti mi to“ | Předčítání aktuálního diktátu. |
| Přefotit | „Miko, vyfotím to znovu“ | Návrat k živému náhledu. |
| Přiložit ke zprávě | „Miko, přilož to ke zprávě“ | Diktát se přidá za rozepsanou otázku, fotka mezi přílohy. |
| Vrátit poslední změnu | „Miko, vrať poslední změnu“ | Vrácení poslední změny diktátu. |
| Vyfotit | „Miko, vyfoť to“ | Pořízení snímku bez přiložení nebo odeslání. |
| Začít nový diktát | „Miko, začni nový diktát“ | Vyprázdnění textu; lze vrátit poslední změnu. |
| Zahájit diktování | „Miko, budu diktovat“ | Otevření nebo přepnutí na diktování. |
| Zapnout fotoaparát | „Miko, zapni fotoaparát“ | Otevření nebo přepnutí na fotoaparát. |
| Zavřít okno | „Miko, zavři okno“ | Ukončení činnosti a zavření společného okna. |

**Kopírovat** a **Přiložit ke zprávě** ponechají okno otevřené. Nic se automaticky
neodesílá; zprávu odešli běžným tlačítkem až po kontrole. V živém náhledu není kopírování
dostupné, nejprve pořiď snímek. Pro přílohy platí nastavené limity; při chybě zůstane hotová
fotografie dostupná. Při nepřístupné schránce se text označí k ručnímu kopírování;
u obrázku se zobrazí chyba. Ve webové verzi kopírování závisí na oprávnění prohlížeče ke schránce.
Desktopová verze používá nativní schránku Electronu, takže kopírování funguje i při
aktivní jiné aplikaci.

Znění a překlady všech povelů jsou upravitelné v **Reakce na události** u skupin
**Diktování**, **Foto** a **Nástroje**. Jejich `phrases.cs` a `phrases.en` jsou jediným
zdrojem hlasových frází; prázdný seznam vypne fráze, nikoli tlačítka. Výchozí hodnoty
jsou v `config.defaults.json`, vlastní hodnoty v `.local/config.json`. Starší neprázdná
knihovna dostane nové systémové povely, existující úpravy a explicitně prázdné seznamy
zůstávají zachované; záměrně prázdná celá knihovna se nedoplňuje. Editor odmítne kolizi
frází dostupných ve stejném kontextu; odlišné nástroje mohou sdílet vlastní fráze.
Přehled **Povely** i nápověda v pracovním okně vycházejí z aktuálních hodnot.

Při diktování vyslovuj povely jako samostatné promluvy s oslovením. Pouhý výskyt slov
povelu uvnitř věty se zapíše jako text. Samostatná oslovená fráze se provede a do textu
nevloží. Ostatní promluvy se v diktování neposílají do chatu ani do modelových místních
povelů. Při přepnutí nebo zavření se rozpracovaný audio úsek zahodí; opožděný výsledek
nesmí vstoupit do jiného nástroje. Psané oslovené příkazy fungují i bez STT.

Dosavadní **„Miko, zruš focení“** zůstává upravitelným ukončením fotoaparátu;
**„Miko, konec diktátu“** ukončí diktování. Společné **Zavřít okno** nebo Escape zavře
kterýkoli nástroj bez automatického kopírování či přiložení. Okno se zavře také při
skrytí stránky, úspoře prostředků nebo změně rozhovoru. Po zavření se pracovní obsah
zahodí a nové otevření začíná prázdné; dlouhodobé uchování diktátů zůstává budoucím
rozšířením. Již přiložené soubory a text vložený do otázky zavření nemaže.

V **Událostech** lze u jednotlivých akcí nadále nastavit reakce a animace. Otevření,
vyfocení i zrušení jsou samostatné akce; modelové místní povely mohou otevřít fotoaparát,
pořídit snímek nebo okno zavřít, ale samotné vyfocení již nic nepřikládá.
