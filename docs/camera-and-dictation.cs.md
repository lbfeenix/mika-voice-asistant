# Kamera, přítomnost a diktování

[Přehled dokumentace](../README.cs.md)

## Přítomnost před kamerou

Jednorázově spusť `npm ci` a `npm run setup:camera`. Druhý příkaz připraví připnutý
runtime [MediaPipe](https://github.com/google-ai-edge/mediapipe) a model [EfficientDet-Lite0](https://developers.google.com/edge/mediapipe/solutions/vision/object_detector#models) z oficiálního úložiště Google, ověří SHA-256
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
