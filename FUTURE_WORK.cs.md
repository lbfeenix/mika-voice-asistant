# Budoucí práce

[English](FUTURE_WORK.md) | **Čeština**

Průběžný seznam odložených úkolů a rozhodnutí z dohod s uživatelem; zkontrolováno 10. listopadu 2026.
Jde o odložené úkoly k budoucímu řešení, nikoli o zadání k okamžité implementaci.
Hotové funkce a platné chování popisuje [README.cs.md](README.cs.md).

## 💡 Pozadí, podlaha a prostředí avatara

Námět zaznamenaný 10. listopadu 2026; odloženo k budoucímu návrhu, nyní neimplementovat. Jde o samostatné rozšíření prostředí, nikoli o znovuotevření dokončeného osvětlení.

Rozpracováno po diskusi s uživatelem 10. listopadu 2026. Uvažované jsou tři režimy; konkrétní vzhled, rozsah a pořadí implementace zůstávají na později.

- **Venkovní prostředí:** skybox (šest textur krychle) nebo 360° panorama doplněné skutečnou velkou podlahou či terénem, který přijímá stín postavy. Samotné panorama není prostorový povrch a při posunu kamery neposkytuje paralaxu blízkých objektů; není preferované jako jediné prostředí.
- Přechod mezi terénem a panoramatem skrýt dostatečnou velikostí terénu, sladěním barev a horizontu, mlhou nebo vzdálenými kopci a vegetací. Omezit kameru tak, aby nebyly vidět okraje, pohled pod terén ani jiné rušivé přechody.
- **Vnitřní prostředí:** skutečná větší místnost, například box se stěnami viditelnými zevnitř, podlahou, stropem a objekty uvnitř. Jednotlivé povrchy mohou mít samostatnou geometrii a materiály. Vyhradit kolem Miky dostatečně velkou volnou plochu pro ruce, předklony, tanec a další animace, aby neprocházela vybavením.
- Samotná geometrie místnosti nezajišťuje kolize. Automatické zabránění průchodu postavy objekty by bylo samostatné rozšíření; při prvním návrhu počítat s bezpečným rozmístěním vybavení podle rozsahu animací a s omezením kamery proti průchodu stěnami a podlahou.
- **Živý obraz:** statický obrázek pozadí, před ním animovaná Mika a nad výjevem statický rám, případně pasparta. Zamknout kameru včetně otáčení, zoomu, posunu a automatických změn záběru; zachovat mluvení, mimiku, gesta a případně dvojklikové interakce s postavou.
- U živého obrazu zachovat společný poměr stran a kompozici pozadí, postavy i rámu při změně velikosti okna. Záběr navrhnout podle dosahu animací; případné ořezávání rukou rámem má být vědomé rozhodnutí.
- Prostředí lze vytvořit přímo v Three.js nebo připravit v Blenderu a exportovat jako glTF/GLB; scénu načítat samostatně od VRM avatara. Při exportu ověřit podporované materiály, převod procedurálních materiálů do textur a omezení přenosu světel a World prostředí; nelze předpokládat shodný vzhled s renderem Blenderu.
- Oddělit viditelné pozadí od osvětlení a odrazů. Pro každé prostředí navrhnout odpovídající kameru, světla a prostor pro animace; v místnosti zvážit pevná světla místo současného směru světla sledujícího kameru a ověřit sladění s MToon materiály postavy.
- Zachovat možnost současného jednoduchého zobrazení, případně jednobarevného či přechodového pozadí. Posoudit čitelnost chatu, portrétní i celotělový záběr, stín pod nohama, velikost prostředků a dopad na výkon.
- Volbu prostředí a upravitelné parametry ukládat do `.local/config.json` s distribučními výchozími hodnotami v `config.defaults.json`; zachovat uživatelské úpravy a explicitní prázdné hodnoty. Obrázky, textury, modely a katalog prostředí vést odděleně od aplikačního kódu, aby změny obsahu nevyžadovaly jeho úpravu.

## ✔️ Trvalá historie rozhovorů

Ukládání, správa a export rozhovorů, obnova po restartu, stavy výměn, zálohy, omezení aktuálního kontextu
a automatické souhrny starších dokončených výměn jsou implementované; viz [README.cs.md](README.cs.md#souhrny-rozhovorů-a-vzpomínky).
Souhrny lze prohlížet se zdroji, vypnout a znovu vytvořit. Zbývá:

- Vyhledávat relevantní původní starší pasáže mimo aktuální okno kontextu a přikládat je k otázce; nyní se používá souhrn.
- Používáním vyhodnotit kvalitu souhrnů, aktualizační interval a prodlevu při dohánění rozsáhlého archivu.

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

Námět z 9. listopadu 2026; uživatel chce později vyzkoušet, nyní neinstalovat ani neimplementovat.

- Vyzkoušet Bark, Chatterbox Turbo, případně jiný generátor, pro smích, uchechtnutí, povzdechy a další neverbální lidské zvuky; podpora češtiny pro tento experiment není nutná.
- Generování nemusí probíhat v reálném čase: předem vytvořit sadu více variant pro aktuálně vybraný hlas, uložit ji a při rozhovoru varianty opakovaně používat a střídat. Po přípravě lze generátor uvolnit z GPU paměti.
- Uživatel nemá studio ani lidi s odpovídajícími hlasy; vlastní nahrávání ani shánění nesourodých stažených nahrávek není preferovaná cesta.
- Nejprve udělat malý poslechový experiment pro jeden hlas. Ověřit přirozenost, podobnost s hlasem řeči, dobu přípravy a nároky na disk a CPU/GPU; automatickou přípravu sad navrhnout až podle výsledků.
- Bark sám nezaručuje shodu s vybraným hlasem Piperu nebo XTTS a oficiálně nepodporuje vlastní klonování hlasu. Porovnat vhodné hlasové předvolby, případně generátor s klonováním nebo následnou konverzi hlasu.
- Zvážit Bark Small a využití kompatibilních existujících závislostí, aby zbytečně nepřibývala další velká GPU instalace. Před instalací ověřit skutečné velikosti a kompatibilitu.
- Sady a jejich katalog držet odděleně od aplikačního kódu a přiřazovat ke konkrétnímu hlasu a nastavení. Jde o opakovaně použitelné reakce, nikoli trvalou audiohistorii odpovědí; pravidla ukládání audia popisuje [README – Hlas odpovědi](README.cs.md#hlas-odpovědi).

## 💡 Samostatný jazyk hlasového výstupu: zážitek jako film s titulky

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
