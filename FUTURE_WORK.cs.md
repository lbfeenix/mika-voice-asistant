# Budoucí práce

[English](FUTURE_WORK.md) | **Čeština**

Průběžný seznam odložených úkolů a rozhodnutí z dohod s uživatelem; zkontrolováno 10. listopadu 2026.
Jde o odložené úkoly k budoucímu řešení, nikoli o zadání k okamžité implementaci.
Hotové funkce a platné chování popisuje [README.cs.md](README.cs.md).

## 💡 Kamera: přítomnost, pozdravy, gesta a rozbor obrazu

Náměty potvrzené uživatelem 13. listopadu 2026. Uživatel má EMEET PIXY Dual-Camera PTZ 4K Webcam. Nyní pouze zaznamenat; implementaci odložit, dokud se uživateli neobnoví kredit pro další práci. Potom společně vybrat úkol z FUTURE_WORK, bez automatického zahájení implementace.

- Zjišťovat přítomnost člověka u počítače a reagovat na příchod či návrat pozdravem, zamáváním nebo jinou animací. Rozlišovat krátké odskočení od delší nepřítomnosti; použít prodlevy proti falešným změnám a opakovanému zdravení. Detekce přítomnosti sama neznamená rozpoznání totožnosti.
- Přítomnost později využít k vhodnému načasování běžných připomínek a vlastní iniciativy Miky. Pravidla pro časově důležité připomínky řešit zvlášť; umožnit nastavit, zda Mika smí sama oslovovat.
- Rozpoznávat jednoduchá gesta jako doplněk hlasu, například zamávání pro oslovení nebo zvednutou dlaň pro zastavení čtení. Ověřit kolize s vestavěným gestem kamery pro přepínání sledování; její vlastní ovládání gesty automaticky neposkytuje události Mice.
- Na výslovný požadavek umožnit ukázat předmět či text do kamery, pořídit fotografii nebo krátké video a přiložit je k rozhovoru pro rozpoznání či další rozbor. Před návrhem ověřit podporu obrázků a videa ve zvolené službě/modelu, limity a případný výběr snímků z videa; neslibovat přímý rozbor videa bez ověření. Jasně zobrazit, co se pořizuje a odesílá.
- Nejprve ověřit běžný obrazový vstup PIXY ve Windows a možnosti souběžného použití s dalšími aplikacemi. Samostatně prozkoumat dostupnost rozhraní pro PTZ, stav sledování a polohu člověka; nepředpokládat přístup k interním detekcím ani dva samostatné obrazové vstupy jen podle označení Dual-Camera.
- Základní přítomnost a gesta přednostně zpracovávat místně bez ukládání videa; oddělit je od výslovného pořízení a odeslání média k rozboru. Rozlišovat stavy „člověk viditelný“, „nikdo není vidět“ a „kamera nedostupná/vypnutá“; chybějící obraz není důkazem odchodu ani nepřítomnost v záběru důkazem nepřítomnosti u počítače.
- Jako první možný celek zvážit přítomnost a pozdrav po návratu; gesta a rozbor médií navrhnout následně. Případné sledování uživatele očima a hlavou avatara vyžaduje zohlednit pohyb PTZ: člověk uprostřed sledovaného obrazu neprozrazuje směr v místnosti bez znalosti natočení kamery.
- Nastavení vést v `.local/config.json` s výchozími hodnotami v `config.defaults.json`; upravitelné pozdravy, přiřazení gest a překlady ukládat odděleně od kódu. Zachovat vlastní i explicitně prázdné hodnoty.

## 💡 Distribuovatelná Windows aplikace a postavička na ploše

Dlouhodobý směr zaznamenaný s uživatelem 12. listopadu 2026; možný výsledný cíl projektu pro další uživatele, nikoli pouze osobní instalaci. Nyní pouze evidovat, neimplementovat. Přepínání obou režimů v jedné aplikaci je technicky možné; konkrétní technologie a rozsah distribuce zůstávají k ověření a rozhodnutí.

- Nabídnout jednu aplikaci s běžným oknem pro rozhovor, nastavení a knihovny a volitelným režimem postavičky na ploše v průhledném bezrámečkovém okně. Přepínat za běhu se zachováním rozhovoru, nastavení a hlasových úloh; oba režimy mají sdílet backend a data bez spuštění druhé nezávislé instance asistenta. Animované pozadí není součástí tohoto preferovaného směru.
- Zachovat pokud možno současný webový frontend a Python backend; nejprve prověřit desktopový obal s vloženým webovým prostředím, například pywebview/WebView2, a zabalený backend. Úplný přepis není předpokladem; volba nástrojů zatím není rozhodnutá. Uživatel nemá ručně instalovat vývojové prostředí ani spouštět server a prohlížeč.
- Rozlišit jednu aplikaci či instalátor od doslova jediného souboru EXE. Posoudit instalovanou i přenosnou distribuci, start a ukončení backendu a hlasových procesů, ikonu u hodin, návrat z režimu postavičky do plného okna a volitelné spuštění po přihlášení. Pro postavičku ověřit průhlednost s 3D vykreslováním, přesouvání, více monitorů a DPI, volbu vždy navrchu a propouštění kliknutí mimo postavu.
- Hlavní překážkou je velikost STT/TTS knihoven, modelů a GPU závislostí včetně odděleného XTTS prostředí. Změřit velikost stažení, instalace i provozní nároky; navrhnout malý základ a volitelně stahované hlasové/modelové balíčky, sdílení použitelných komponent, odinstalaci nepotřebných balíčků a aktualizace bez opětovného stahování všech modelů.
- Stanovit podporované verze Windows a hardwarové profily; ověřit běh bez NVIDIA GPU, CPU variantu a případné jiné GPU backendy místo předpokládané univerzální kompatibility. Měřit RAM/VRAM, místo na disku, latenci a kvalitu, zjistit dostupné prostředky a nabídnout odpovídající modely či srozumitelné omezení funkcí. Podporu dalších operačních systémů posoudit samostatně; balení pro Windows ji samo nezajišťuje.
- Před veřejnou distribucí provést inventuru licencí kódu, přibalených knihoven a runtime komponent, STT/TTS vah, hlasových referencí a přednastavených postav, animací, zvuků, textur a dalších prostředků. U každé položky evidovat původ, autora, konkrétní licenci, oprávnění k redistribuci a úpravám, případná komerční omezení a požadované uvedení autorství; chybějící nebo nejasná oprávnění vyřešit náhradou či vyřazením z distribučního balíčku. Soukromé použití ani možnost soubor stáhnout nejsou potvrzením práva jej přibalit.
- Připravit čistou instalaci pro jiného uživatele: oddělit aplikační soubory od zapisovatelných nastavení, modelů a historie, zachovat vlastní obsah a explicitní prázdné hodnoty při aktualizacích a nepřibalovat osobní data ani přihlášení. Ověřit instalaci, aktualizaci, odinstalaci a první spuštění na čistém počítači; před vydáním prověřit také distribuční podmínky používaného přihlašování a externích služeb.

## ❌ 3D prostředí avatara

Námět zaznamenaný 10. listopadu 2026; odloženo k budoucímu návrhu, nyní neimplementovat. Jde o samostatné rozšíření prostředí, nikoli o znovuotevření dokončeného osvětlení.

Rozpracováno po diskusi s uživatelem 10. listopadu 2026. Uvažované jsou dva typy 3D prostředí; konkrétní vzhled, rozsah a pořadí implementace zůstávají na později.

- **Venkovní prostředí:** skybox (šest textur krychle) nebo 360° panorama doplněné skutečnou velkou podlahou či terénem, který přijímá stín postavy. Samotné panorama není prostorový povrch a při posunu kamery neposkytuje paralaxu blízkých objektů; není preferované jako jediné prostředí.
- Přechod mezi terénem a panoramatem skrýt dostatečnou velikostí terénu, sladěním barev a horizontu, mlhou nebo vzdálenými kopci a vegetací. Omezit kameru tak, aby nebyly vidět okraje, pohled pod terén ani jiné rušivé přechody.
- **Vnitřní prostředí:** skutečná větší místnost, například box se stěnami viditelnými zevnitř, podlahou, stropem a objekty uvnitř. Jednotlivé povrchy mohou mít samostatnou geometrii a materiály. Vyhradit kolem Miky dostatečně velkou volnou plochu pro ruce, předklony, tanec a další animace, aby neprocházela vybavením.
- Samotná geometrie místnosti nezajišťuje kolize. Automatické zabránění průchodu postavy objekty by bylo samostatné rozšíření; při prvním návrhu počítat s bezpečným rozmístěním vybavení podle rozsahu animací a s omezením kamery proti průchodu stěnami a podlahou.
- Prostředí lze vytvořit přímo v Three.js nebo připravit v Blenderu a exportovat jako glTF/GLB; scénu načítat samostatně od VRM avatara. Při exportu ověřit podporované materiály, převod procedurálních materiálů do textur a omezení přenosu světel a World prostředí; nelze předpokládat shodný vzhled s renderem Blenderu.
- Oddělit viditelné pozadí od osvětlení a odrazů. Pro každé prostředí navrhnout odpovídající kameru, světla a prostor pro animace; v místnosti zvážit pevná světla místo současného směru světla sledujícího kameru a ověřit sladění s MToon materiály postavy.
- Zachovat možnost současného jednoduchého zobrazení, případně jednobarevného či přechodového pozadí. Posoudit čitelnost chatu, portrétní i celotělový záběr, stín pod nohama, velikost prostředků a dopad na výkon.
- Volbu prostředí a upravitelné parametry ukládat do `.local/config.json` s distribučními výchozími hodnotami v `config.defaults.json`; zachovat uživatelské úpravy a explicitní prázdné hodnoty. Obrázky, textury, modely a katalog prostředí vést odděleně od aplikačního kódu, aby změny obsahu nevyžadovaly jeho úpravu.

## ✔️ Živý obraz

Podsekce Avatar → Zobrazení již obsahuje společnou volbu Pozadí a orámování: Transparentní (bez rámu), Dle aplikace (gradient s tenkým rámečkem) a Obraz (výběr obrázku pozadí a rámu obrazu). Obrázky se ukládají do místní knihovny a záloh. Výběr rámů nabízí Bez rámu a první rám 01, složený z otočených rohů a opakovaných stran podle datového katalogu. Dekorativní vrstva se přizpůsobuje velikosti okna a přesahuje oblast avatara o odsazení stránky. Zbývající původní záměr: statický obrázek pozadí, před ním animovaná Mika a nad výjevem statický rám, případně pasparta. Zamknout kameru včetně otáčení, zoomu, posunu a automatických změn záběru; zachovat mluvení, mimiku, gesta a případně dvojklikové interakce s postavou.

- U živého obrazu zachovat společný poměr stran a kompozici pozadí, postavy i rámu při změně velikosti okna. Záběr navrhnout podle dosahu animací; případné ořezávání rukou rámem má být vědomé rozhodnutí.
- Jako další volitelné vylepšení umožnit nahrát video na pozadí vedle současných obrázků; námět zaznamenaný 15. listopadu 2026, implementaci odložit. Pro první verzi zvážit krátká videa v podporovaných formátech (například MP4/WebM), přehrávaná automaticky ve smyčce bez zvuku, s animovanou Mikou před videem a volitelným statickým rámem. Zachovat výběr obrázkových pozadí a společnou kompozici při změně velikosti okna. Rozšířit knihovnu, kontrolu uploadu, ukládání a zálohy; navrhnout velikostní limity a poskytování videa po částech bez načítání celého souboru do paměti. Ošetřit nepodporované video, chyby přehrávání a pozastavení mimo viditelné zobrazení; ověřit dopad na výkon a velikost záloh. Automatický převod a kompresi libovolných formátů posoudit samostatně. Jde o možnost živého obrazu v aplikaci, nikoli o změnu preferovaného směru postavičky na ploše.

## ✔️ Trvalá historie rozhovorů

Ukládání, správa a export rozhovorů, obnova po restartu, stavy výměn, zálohy, omezení aktuálního kontextu
a automatické souhrny starších dokončených výměn jsou implementované; viz [README.cs.md](README.cs.md#souhrny-rozhovorů-a-vzpomínky).
Souhrny lze prohlížet se zdroji, vypnout a znovu vytvořit. Zbývá:

- Vyhledávat relevantní původní starší pasáže mimo aktuální okno kontextu a přikládat je k otázce; nyní se používá souhrn.
- Používáním vyhodnotit kvalitu souhrnů, aktualizační interval a prodlevu při dohánění rozsáhlého archivu.

## 💡 Automatická organizace nepřetržité komunikace

Návrh dohodnutý s uživatelem 12. listopadu 2026; jde o budoucí návrh a implementaci, nyní neprovádět. Mika má být stále dostupným asistentem, takže běžné používání nemá vyžadovat ruční zakládání, přepínání ani ukončování diskusí. Základem je nepřetržitý proud přijatých zpráv s několika pohledy na tentýž záznam.

- Rozlišit časově související **rozhovory/setkání** od dlouhodobých **témat**. Jedna zpráva může patřit do setkání a současně do tématu; běžné odbočky nemusejí být násilně přiřazeny k tématu. Zprávy mezi pohledy nekopírovat.
- Nabídnout pohledy **Právě teď** (živá komunikace), **Historie** (úplná chronologie s vyhledáváním), **Rozhovory** (časová seskupení a jejich shrnutí), **Témata** (stav, rozhodnutí, otevřené otázky, související zprávy) a **Paměť** (trvalé údaje se zdroji a platností). Výchozím pohledem zůstává živá komunikace; prohlížení staršího obsahu samo nepřepíná cíl nových zpráv.
- Rozhraní má umožnit navázat na téma nebo zprávu, opravit chybné automatické zařazení a výslovně uložit či zapomenout vzpomínku. Dočasný rozhovor bez dlouhodobé paměti může být samostatnou uživatelskou volbou. Při návratu ke starému tématu umožnit výslovný povel „Navázat na toto“.
- Rozhovory vytvářet automaticky podle neaktivity, rozloučení a opětovného oslovení. Hranice slouží k organizaci historie, nikoli k zapomenutí tématu; pozdější výslovná návaznost má přednost před časovým odstupem. Umožnit opravu nebo sloučení chybně rozdělených setkání.
- Při každé otázce rychle vybrat omezený kontext: nedávné výměny, stav pravděpodobného tématu, relevantní výslovné vzpomínky a podle potřeby dohledané původní pasáže. Sémantické vyhledávání může najít kandidátní pasáže, ale nemá samo rozhodovat o návaznosti. Při nejistotě nezařazovat trvale; doptat se pouze tehdy, když nejasnost mění odpověď.
- Aktualizovat témata a souhrny na pozadí, aby jejich přepočet neblokoval odpověď. Selhání organizace nesmí bránit běžnému rozhovoru. Původní zprávy zůstávají autoritativním záznamem; při opravě nebo přegenerování lze odvozené zařazení a souhrny obnovit.
- Rozlišit tvrzení uživatele, návrh asistenta, přijaté rozhodnutí a nejistý odhad. Automatické souhrny témat mohou zachycovat pracovní stav, ale trvalou osobní paměť vytvářet jen na základě výslovného pokynu nebo po nabídce ke schválení. Uchovávat původ, čas, platnost a opravy; novější výslovná oprava má přednost a rozpory se nesmějí tiše slévat.
- Datový návrh má oddělit původní zprávy/výměny, časová seskupení rozhovorů, témata a jejich vazby na zprávy, odvozené stavové souhrny a jednotlivé vzpomínky. Přílohy zůstávají připojené ke zdrojovým výměnám. Zmínka o možném úkolu sama o sobě nevytváří připomínku.
- Ověřit automatické třídění české i anglické komunikace, odbočky a návraty k podobným tématům, přesnost obnovy otevřených rozhodnutí, práci s opravami a rozpory, odezvu i možnost vysledovat každou odvozenou informaci ke zdroji. Záznam řeči se týká pouze komunikace přijaté jako určené Mice, nikoli nepřetržitého ukládání okolního zvuku.
## ✔️ Relevantní dlouhodobá paměť

Ručně vyplňovaný profil, výslovné ukládání a zapomenutí vzpomínky jsou hotové. Volné formulace může ve stejném požadavku rozpoznávat model rozhovoru; přitom může zadaný údaj stručně formulovat nebo vybrat ID vzpomínky k odstranění. Přesné místní fráze zůstávají první cestou bez LLM.
Přehled umožňuje přidání, opravu, smazání a vypnutí používání vzpomínek; zachovává zdroj a data vzniku/úpravy.
Základní výběr podle společných slov a posledních vzpomínek funguje napříč rozhovory bez embeddingů;
viz [README.cs.md](README.cs.md#souhrny-rozhovorů-a-vzpomínky).
Automatická dlouhodobá paměť zůstává odložená. Zbývá:

- Vyhodnotit sémantické vyhledávání, synonyma a případné embeddingy pro lepší výběr relevantních vzpomínek.
- Navrhnout případné automatické návrhy vzpomínek, pravidla souhlasu a řešení rozporů; nyní se ukládá pouze výslovně.
- Při rozšíření dál rozlišovat původní zprávy, souhrny a odvozené informace, jejich zdroj a stáří.
- Paměť Miky budovat z jejích vlastních rozhovorů a výslovně převzatých údajů; historii běžného ChatGPT nepoužívat jako společnou historii ani jako automatický zdroj témat. Uživatel s oběma asistenty komunikuje jinak a o jiných věcech.

## ✔️ Volné formulace povelů a emoji odpovědí

Interpretace místních událostí, ovládání hudby/tance a výslovných paměťových operací modelem je implementovaná v běžném požadavku rozhovoru, s ověřením identifikátorů a potvrzením z odesílající stránky. Hotové je i upravitelné přiřazení emoji odpovědí k mimice, vestavěným/VRMA gestům a přímý náhled animací; viz [README.cs.md](README.cs.md#volně-formulované-místní-povely-přes-model).

Zbývající ověření:

- Vyhodnotit české/anglické parafráze, nejednoznačná zadání, skutečné přepisy STT a prodlevu s připojeným modelem; syntetické testy nepotvrzují spolehlivost interpretace.
- Vizuálně ověřit časování emoji a přednost animací se skutečnými hlasy, nahranými klipy a různými avatary; časování zůstává přibližné bez zarovnání na slova.

## ❌ Podpora jiných LLM

Podpora dalších poskytovatelů zůstává odložená.

- Umožnit kromě ChatGPT použít jiné poskytovatele i lokální modely, například přes Ollama.
- Oddělit poskytovatele LLM od STT, TTS, historie a paměti tak, aby šel vyměnit bez přepisování celé aplikace.
- Vyřešit výběr modelu, streamování, přerušování a rozdílné možnosti kontextu jednotlivých poskytovatelů.
- Určit pravidla pro sdílení historie a paměti mezi poskytovateli a srozumitelně zobrazovat, kam se text odesílá.
- Zachovat rozpočtovou preferenci uživatele: bez dalšího předplatného, přednostně zdarma a lokálně;
  případné výdaje nejvýše přibližně 15 USD jednorázově bez nového souhlasu s jiným rozpočtem.

## ❌ Doplňkové kosti a vlastní výrazy v animacích VRMA

Odloženo po dohodě s uživatelem 6. listopadu 2026; nyní neimplementovat.

- U animace umožnit vypsat skutečně animované kosti a výrazy a porovnat je s vybraným avatarem.
- Rozlišit podporované, chybějící a zatím nepřehrávané stopy; přítomnost kosti v souboru sama neznamená, že je animovaná.
- Prozkoumat například pohyb kočičích uší nebo ocasu: může být řízen vlastními kostmi či vlastními výrazy, nikoli standardní humanoidní kostrou.
- Případně doplnit jednoduché přiřazení vlastních kostí/výrazů ke konkrétnímu modelu; nerozpoznávat doplňky automaticky jako podmínku implementace.
- Chybějící cílové kosti či výrazy bezpečně přeskočit a přehrát zbytek; při nulovém využitelném pohybu dát srozumitelnou informaci.
- Zvážit podporu čistě výrazových VRMA, které současný import odmítá bez rotací humanoidních kostí.
- Zachovat přednost artikulace, mrkání a vlastní mimiky aplikace při případném přehrávání výrazů ze souboru.


## ❌ Nastavitelné délky přechodů animací a póz

Námět z 6. listopadu 2026; po dohodě s uživatelem odloženo, nyní neimplementovat.

- Zvážit samostatnou délku náběhu a návratu pro každou animaci; u statických póz také délku výdrže.
- Rozlišit prolínání uvnitř časové osy klipu od samostatného přechodu do počáteční pózy před přehráním celého klipu a návratu po jeho konci.
- Zachovat současné individuální přechody vestavěných gest a automatické vyhlazování přerušení, dokud se nenavrhne společné ovládání.
- Delší prolínání uvnitř klipu může potlačit začátek či konec pohybu; ošetřit krátké klipy a srozumitelně vysvětlit dopad nastavení na celkovou délku.
- Samotná interpolace neřeší kolize končetin ani kontakt chodidel s podlahou; složitější přechody a mezistavy lze připravit v Blenderu.


## ❌ Třetí lokální hlasový model vedle Piperu a XTTS

Námět z 9. listopadu 2026; po dohodě s uživatelem odloženo, nyní neimplementovat.

- Vyhodnotit vícejazyčný TTS s podporou češtiny: cílem je přirozenější hlas než Piper a kratší čekání než u XTTS; samotný český model Pocket TTS Czech nevyhovuje požadavku na více jazyků.
- Porovnat Supertonic 3, OmniVoice a Chatterbox na stejných českých i cizojazyčných ukázkách: přirozenost, výslovnost, čas do prvního zvuku, celkovou rychlost a nároky na CPU/GPU a paměť na uživatelově počítači.
- U Supertonicu 3 zohlednit ukončenou oficiální podporu a před výběrem ověřit případného nástupce nebo udržovanou komunitní verzi; u Chatterboxu ověřit konkrétní českou variantu a její vícejazyčnost, nepřenášet rychlost anglických variant Turbo/Nano automaticky na češtinu.
- Chatterbox byl dříve diskutovaným projektem, uživatel ho však neupřednostňuje. Konkrétní model doporučit až podle poslechu a měření; nyní pouze zaznamenat námět bez instalace či integrace.

## 💡 Generované sady smíchu a dalších hlasových reakcí

Poslechový experiment z 11. listopadu 2026: oddělené CosyVoice 2 vytvořilo první sadu šesti pokusů se smíchem a tří dechových projevů podle reference uloženého hlasu XTTS Narelle Moon. Poslechová stránka je v `test-output/vocal-reactions/first-narelle/index.html`; uživatel potvrdil ruční přehrávání vybrané sady v aplikaci. Je doplněné nepovinné přiřazení hlasových projevů událostem.

- Po hlášení uživatele o 99% CPU nespouštět další náročný běh bez předchozího upozornění. Příprava, instalace i generování používají jediné logické jádro a nižší prioritu; dědění omezení bylo ověřeno i na skutečném podřízeném procesu. Dohled každé dvě sekundy kontroluje dostupnou RAM a při poklesu pod 3 GB generování ukončí. Nejde o pevný limit přidělené paměti; disk a GPU nejsou omezené.

- Nejvyšší priorita je věrnost právě zvolenému hlasu Miky; model pro tuto úlohu nemusí mluvit česky ani generovat slova.
- Nejnovější hodnocení uživatele (11. listopadu 2026) nahrazuje předběžný výběr dechu a povzdechu: napříč několika vyzkoušenými hlasy je použitelný pouze smích. Jemný dech a krátký povzdech odpovídají hlasu, ale jako projevy nejsou užitečné. Po poslechovém ověření je nahradit dlouhým povzdechem a slyšitelným hlasovým dýcháním. Noví kandidáti používají přesnou původní referenci v `data/vocal-reaction-breath-followup.json`; neověřené kandidáty nepřebírat jako předlohy pro konverzi.
- Poslechové hodnocení navazujícího kola: pět ze šesti kandidátů bylo odmítnuto jako nepoužitelných. Pouze `breathing-47` uživatel popsal jako docela pěkné hlasové „háh“, které by mohlo vyjadřovat rezignaci nebo obrazné mávnutí nad něčím rukou. Zachovat jej jako kandidáta na tento projev, nikoli jako dýchání nebo dlouhý povzdech; podobnost hlasu nebyla posouzena. Použitelné náhrady původního dechu a povzdechu zůstávají nevyřešené.
- Poslechové hodnocení uživatele: `laughter-pair-41` zní nejlépe a podobá se hlasu Narelle Moon, proto je hlavním vzorem pro další pokusy. `laughter-pair-42` je druhá volba a podobá se hlasu trochu. Samostatný `laughter-42` se líbí jako zvuk, ale hlasu se příliš nepodobá; příjemnost zvuku sama nesplňuje prioritu věrnosti hlasu. Z dechových projevů vede nejjemnější `breath-43`, potom `breath-41`; znějí žensky, což vyhovuje, ale podobnost s konkrétním hlasem uživatel nedokáže posoudit. Ostatní klipy nebyly výslovně odmítnuty. Výběr a hodnocení jsou v `data/vocal-reaction-evaluations.json`.
- Ve druhém kole žádná z variant `laughter-pair-44`, `45` a `46` podle uživatele nepřekonala původní `laughter-pair-41`. Zabarvení `46` je v pořádku, ale jde o krátký povzdech, nikoli smích; označit ji jako kandidáta na povzdech, bez předpokládaného pořadí vůči předchozím dechům. Dvojitá značka smíchu nezaručuje skutečný typ projevu.
- Obměny `laughter-pair-41` s tempem 0,94 a 1,06 uživatel vnímá jako téměř stejné jako originál; nepřinesly výraznější pestrost. Jako hlavní smích zachovat originál.
- Připravená první trvalá sada `narelle-moon-v1`: smích `41`, jemný dech `43` a krátký povzdech `46`, celkem 144 132 bajtů audia. Ruční přehrávání v aplikaci uživatel potvrdil. Sada je přesně navázaná na ID hlasu, bez náhrady pro jiné hlasy; soubory, názvy a přiřazení jsou mimo zdrojový kód v `.local/vocal-reactions/`.
- Doplněna automatická příprava při změně hlasu: hotová sada se použije, chybějící vznikne konverzí ověřených datových předloh podle reference z vybraného TTS hlasu. Běží jedna úloha pro poslední výběr; staré požadavky a zrušené úlohy se nezveřejní. Rozhraní ukazuje průběh, zrušení a opakování. Konverze má jedno CPU jádro, nízkou prioritu a rezervu 3 GB RAM; reference sdílí běžné TTS bez další kopie XTTS. Existující i explicitně prázdné sady se zachovávají. Skutečný převod pro Kasandru vytvořil tři klipy (149 892 bajtů) a ověřil následné použití bez generování. Posoudit podobnost nových sad poslechem; melodické pobrukování a další typy projevů zůstávají otevřené.
- Událostem lze přiřadit typ uloženého hlasového projevu. Přehraje se před textem a respektuje časování animace, interval opakování a přerušení celé reakce. Chybějící zvuk pro aktuální hlas se přeskočí; nepoužívá se hlas jiné postavy ani syntéza jako náhrada. Původní definice událostí a explicitně prázdná přiřazení se zachovávají. Ověřit konkrétní přiřazení a přirozenost v kontextu událostí; automatické vkládání do běžných textových odpovědí a melodické pobrukování zůstávají dalšími kroky.
- První sada používá přímé generování s hlasovou referencí. Podle poslechu zvážit následnou konverzi do stejného hlasu, další typy smíchu, povzdechy a samostatný experiment s melodickým pobrukováním.
- Generování nemusí probíhat v reálném čase: předem vytvořit sadu více variant pro aktuálně vybraný hlas, uložit ji a při rozhovoru varianty opakovaně používat a střídat. Po přípravě lze generátor uvolnit z GPU paměti.
- Uživatel nemá studio ani lidi s odpovídajícími hlasy; vlastní nahrávání ani shánění nesourodých stažených nahrávek není preferovaná cesta.
- První poslechové hodnocení a výběr klipů jsou uložené v datovém souboru. Další automaticky převedené sady hodnotit na přirozenost, podobnost s hlasem řeči a případná nechtěná slova; výsledek automatické konverze není potvrzením poslechové kvality.
- Přímé použití Barku ani jiného generátoru bez hlasové reference nezaručuje podobnost s hlasem Piperu či XTTS; dát přednost variantě s hlasovou referencí nebo následnou konverzí, pokud poslech potvrdí lepší shodu.
- Ověřit aktuálně udržované převodníky hlasu a jejich vhodnost pro neverbální zvuky; Seed-VC je archivovaný, proto jej nepovažovat bez dalšího ověření za výchozí volbu.
- Změřit velikost stažených modelů i výsledných klipů. Uchovávat jen krátké komprimované klipy v sadě oddělené od aplikačního kódu, přiřazené ID hlasu a nastavení; příprava proběhne předem, při hovoru se klipy pouze vybírají a střídají.
- Sady a jejich katalog držet odděleně od aplikačního kódu a přiřazovat ke konkrétnímu hlasu a nastavení. Jde o opakovaně použitelné reakce, nikoli trvalou audiohistorii odpovědí; pravidla ukládání audia popisuje [README – Hlas odpovědi](README.cs.md#hlas-odpovědi).

## ❌ Samostatný jazyk hlasového výstupu: zážitek jako film s titulky

Námět z 6. listopadu 2026; po dohodě s uživatelem odloženo, nyní neimplementovat.

- Umožnit mluvit česky a dostávat české textové odpovědi LLM, ale poslouchat jejich anglický překlad; cílem je pocit jako při sledování filmu v cizím jazyce s českými titulky.
- Přidat samostatný jazyk hlasového výstupu, výchozí podle jazyka komunikace, a vybírat hlasy i knihovnu hlasů podle něj; zachovat nezávislé nastavení STT.
- Před TTS přeložit odpověď do zvoleného jazyka hlasového výstupu. Samotný výběr cizojazyčného hlasu text nepřeloží; český originál ponechat v chatu a historii.
- Vyřešit překlad při postupném předčítání, pořadí úseků, přerušení a opakované přehrání; posoudit prodlevu a zachování významu při překladu po větách.
- Případné časování či zvýrazňování českého textu podle cizojazyčného audia navrhnout později; překlad může změnit délku a členění vět.
- Zachovat rozhodnutí neukládat audio trvale; při opakovaném přehrání respektovat aktuální jazyk a hlas.

## ✔️ Tanec avatara podle živé hudby

Hotové funkce, nastavení a omezení popisuje [README – Tanec avatara podle živé hudby](README.cs.md#tanec-avatara-podle-živé-hudby).

Zbývá:

- Vizuálně ověřit rozšířený pohyb a jeho doladění na uživatelově avatarovi: měkký obrat podřepu, zeslabení při ztrátě důvěry, souměrnost a návaznost tempa. Ověřit také další postavy a proporce; automatické testy kostry nenahrazují vizuální posouzení.
- Vyhodnotit další skutečnou hudbu a zlepšovat spolehlivost sledování rytmu, zejména husté synkopy a nejednoznačnost polovičního/dvojnásobného tempa.
- Rozšířit taneční prvky a choreografii o kroky a přechody se střídavým zvedáním chodidel; současná IK zachovává kontakt chodidel s podlahou.
- Doplnit nastavitelný časový posun synchronizace pohybu se slyšenou hudbou, včetně Bluetooth sluchátek.
- Doplnit zjišťování prvního beatu uvnitř nahraného tanečního klipu a automatické určování jeho BPM; nyní se BPM zadává ručně a první autorský beat se předpokládá v čase nula.
- Implementovat nativní zachytávání pro Linux přes monitory PulseAudio/PipeWire; registr poskytovatelů je připravený, funkční linuxový zdroj zatím není.
- Rozšířit ověření sdíleného zvuku na další kombinace prohlížečů a zařízení. Dosavadní uživatelské ověření a omezení Firefoxu jsou popsané v README.

## ✔️ Směr avatarů: zachovat VRM, MMD pouze jako budoucí možnost

VRM/VRMA zůstává základem aplikace; viz [README – Avatar](README.cs.md#avatar).
Podpora MMD není nyní plánovaná ani podmínkou dalšího rozvoje. Pro případné budoucí posouzení:

- Případná budoucí podpora MMD modelů i animací vedle VRM je technicky možná, ale vyžadovala by samostatnou integraci a ověření vhodného runtime. MMD a VRM nejsou přímo zaměnitelné; přenos pohybu vyžaduje přizpůsobení kostry, IK a proporcí, mimika vlastní mapování a fyzika se automaticky nepřenáší.
- Existující babylon-mmd dokládá možnost přenosu animací mezi MMD a humanoidními postavami, ale není přímo zapojený do současného Three.js přehrávače. Nejde o záruku kompatibility každého modelu nebo animace.
- MMD samo neřeší generování tance podle libovolné živé hudby. Případné doplnění či změna systému by byly náročnější, nikoli principiálně nemožné; nyní nejsou plánované a nejsou podmínkou rozvoje Miky.

## 💡 Samostatné zahájení rozhovoru podle kontextu

Potvrzený plán z dohody s uživatelem 7. listopadu 2026; implementovat v budoucnu, nikoli v rámci tohoto zápisu.

- Umožnit Mice občas samostatně zahájit běžný rozhovor, nejen připomínat úkoly: navázat na dřívější téma, zeptat se na výsledek, nabídnout zajímavost nebo hravou otázku podle zájmů uživatele.
- Využívat relevantní historii, dostupnou paměť a skutečně známé události; nepředstírat znalost okolí, činnosti uživatele nebo obsahu hudby bez příslušného zdroje.
- Oddělit rozhodování aplikace o vhodné chvíli od návrhu promluvy modelem; model smí zvolit i mlčení. Nevolat LLM nepřetržitě a nespouštět promluvu povinně při každém uplynutí intervalu.
- Zohlednit nedávno použitá témata, aby se neopakovala. Při nezájmu či chybějící odpovědi uživatele nepokračovat v pobízení a nevyžadovat pozornost.
- Nabídnout nastavitelnou míru iniciativy, četnost, klidové hodiny a snadné dočasné i trvalé vypnutí, včetně hlasového povelu typu „Miko, teď mě neruš“.
- Koordinovat iniciativu s nasloucháním, hlasovým i textovým rozhovorem, TTS a animacemi; nemluvit přes uživatele ani probíhající odpověď. Návrh musí fungovat v Mice bez závislosti na plánovaných úlohách přímo v ChatGPT.

## ✔️ Krátké spontánní průpovídky a hlasové projevy

Aktuální chování a nastavení popisuje [README – Krátké spontánní průpovídky](README.cs.md#krátké-spontánní-průpovídky).

Zbývá:

- Používáním doladit četnost, pestrost hlášek a jejich podání zvoleným hlasem.
- Volitelně doplnit občasné generování nových variant přes LLM.
- Případně rozšířit pohybový doprovod o pohupování nebo taneční prvky.
- Pro skutečně hudební pobrukování zvážit samostatné krátké zvukové prostředky postavy; nezavádět trvalé ukládání generovaných odpovědí ani audiohistorii.
- Případné faktické hlášky (například o počasí) podmínit odpovídajícím zdrojem dat.

## ✔️ Reakce na události

Společný seznam systémových a vlastních událostí, přesun spouštěčů z animací a návazné reakce Chyba/Zamítnutí jsou implementované; nastavení popisuje [README – Reakce na události](README.cs.md#reakce-na-události).

- Používáním doladit výchozí repliky, časování a rozsah automatických událostí.
- Po ověření převodu starších konfigurací zvážit odstranění nepoužívaných historických klíčů z metadat a jazykových profilů. Zatím je uchovat pro kompatibilitu; runtime má pouze jednu cestu spouštění.
