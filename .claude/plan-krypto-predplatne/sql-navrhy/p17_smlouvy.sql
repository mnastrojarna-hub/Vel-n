-- =============================================================================
-- PŘEDPLATNÉ p17: smluvní šablony (P13 A6, E5) — Velín → Dokumenty → Šablony, text upravitelný obsluhou.
--   subscription_contract               — Smlouva o předplatném MotoGo24 (prozatímní text P5a + P5b; advokát schválí později)
--   subscription_amendment              — Dodatek při přechodu na vyšší tarif (P5b §B)
--   rental_contract_subscription_note   — úprava ceny v nájemní smlouvě / předávacím protokolu u výpůjčky z předplatného (R18)
-- Provozovatel je v textu DOSLOVA (MotoGo24 s.r.o., IČO 29909864, Mezná 9, 393 01 Mezná, C 36876 KS České Budějovice),
-- ne přes {{company_*}}. Na `document_templates.type` není CHECK (ověřeno 2026-12-14), jen UNIQUE(type).
-- Odstavce s atributem data-only="annual" / data-only="monthly" tiskne edge jen u dané úhrady (_shared/subscription/docs.ts);
-- když je obsluha v editoru odstraní, vytisknou se obě varianty čl. 6.2 (znění P5a). Proměnné {{…}} plní edge:
-- docs.ts (smlouva, dodatek) a generate-document/subscription-note.ts (úprava nájemní smlouvy).
-- Stejný text je vestavěný v edge (_shared/subscription/contract-text-*.ts) — použije se, když řádek chybí / je vypnutý.
-- Idempotentní: existující šablonu NEPŘEPISUJE (ON CONFLICT DO NOTHING) — lze pustit opakovaně.
-- =============================================================================
INSERT INTO public.document_templates (type, name, content_html, active, version)
VALUES
  ('subscription_contract', 'Smlouva o předplatném MotoGo24', $mgc$<h1>SMLOUVA O PŘEDPLATNÉM MotoGo24</h1>
<p>č. {{subscription_number}}</p>
<p>uzavřená podle § 1746 odst. 2 zákona č. 89/2012 Sb., občanský zákoník, prostředky komunikace na dálku</p>
<h2>1. Smluvní strany</h2>
<p><strong>Poskytovatel:</strong> MotoGo24 s.r.o., IČO 29909864, se sídlem Mezná 9, 393 01 Mezná, zapsaná v obchodním rejstříku vedeném Krajským soudem v Českých Budějovicích, oddíl C, vložka 36876; není plátcem DPH; e‑mail info@motogo24.cz, tel. +420 774 256 271, datová schránka 2xfihrd.</p>
<p><strong>Zákazník:</strong> {{customer_name}}, nar. {{customer_birth_date}}, bytem {{customer_address}}, e‑mail {{customer_email}}, tel. {{customer_phone}}.</p>
<h2>2. Výklad pojmů</h2>
<p>2.1 <strong>Předplatné</strong> — oprávnění Zákazníka po dobu trvání této smlouvy opakovaně uzavírat s Poskytovatelem nájemní smlouvy k motocyklům, aniž by za jednotlivou výpůjčku hradil nájemné, v rozsahu a za podmínek sjednaného Tarifu.</p>
<p>2.2 <strong>Tarif</strong> — {{plan_name}} s parametry podle čl. 4.</p>
<p>2.3 <strong>Den aktivace</strong> — den, kdy Poskytovatel obdržel první platbu (první splátku, nebo celou cenu za Období).</p>
<p>2.4 <strong>Období</strong> — 12 po sobě jdoucích měsíců počínaje Dnem aktivace; každé další Období na předchozí bezprostředně navazuje.</p>
<p>2.5 <strong>Výpůjčka z předplatného</strong> — nájem motocyklu sjednaný rezervací, při které Zákazník čerpá Předplatné.</p>
<p>2.6 <strong>Nájemní podmínky</strong> — všeobecné obchodní podmínky Poskytovatele pro pronájem motocyklů ve znění účinném v den vytvoření rezervace a nájemní smlouva uzavíraná ke každé výpůjčce.</p>
<p>2.7 <strong>Samoobslužná pobočka / pobočka s obsluhou</strong> — typ pobočky uvedený u každé pobočky na webu www.motogo24.cz a v aplikaci MotoGo24.</p>
<p>2.8 <strong>Běžná cena</strong> — cena podle ceníku Poskytovatele platného v den vytvoření rezervace.</p>
<p>2.9 <strong>Zákaznický účet</strong> — účet Zákazníka na webu a v aplikaci, pod kterým bylo Předplatné zakoupeno.</p>
<h2>3. Předmět smlouvy</h2>
<p>3.1 Poskytovatel se zavazuje umožnit Zákazníkovi po dobu trvání smlouvy čerpat Předplatné a Zákazník se zavazuje zaplatit cenu podle čl. 6.</p>
<p>3.2 Ke každé Výpůjčce z předplatného se uzavírá samostatná nájemní smlouva, která se řídí Nájemními podmínkami. Od běžného nájmu se liší pouze tím, že nájemné za motocykl a půjčovné za výbavu podle čl. 4.3 činí 0 Kč. Všechny ostatní povinnosti nájemce — zejména doložení totožnosti a řidičského oprávnění, převzetí a vrácení, péče o motocykl, odpovědnost za škodu a spoluúčast, smluvní pokuty a úhrada pokut a poplatků — platí beze změny.</p>
<p>3.3 Předplatné opravňuje k rezervaci podle aktuální dostupnosti. Nezakládá nárok na určitý motocykl, termín ani pobočku; rezervace vzniká až jejím potvrzením v rezervačním systému.</p>
<p>3.4 Předplatné je vázáno na osobu Zákazníka a jeho Zákaznický účet a je nepřenosné. Výpůjčku z předplatného smí sjednat a motocykl při ní řídit pouze Zákazník.</p>
<p>3.5 Zákazník může mít v téže době jen jedno Předplatné.</p>
<h2>4. Tarif</h2>
<p>4.1 Sjednané parametry:</p>
<table class="info-table"><tr><th>Parametr</th><th>Hodnota</th></tr><tr><td>Tarif</td><td>{{plan_name}}</td></tr><tr><td>Nejdelší jedna výpůjčka</td><td>{{max_rental_days}} dní</td></tr><tr><td>Povinná pauza mezi výpůjčkami</td><td>{{pause_days}} dní</td></tr><tr><td>Pobočky</td><td>{{branches_label}}</td></tr><tr><td>Přistavení a odvoz motocyklu (jen v České republice)</td><td>základní poplatek podle ceníku + {{delivery_km_rate}} Kč za kilometr; i ze samoobslužných poboček</td></tr><tr><td>Nejvýše současně vedených budoucích rezervací</td><td>{{max_future_bookings}}</td></tr><tr><td>Motocyklů půjčených současně</td><td>1</td></tr></table>
<p>4.2 Předplatné zahrnuje všechny motocykly z nabídky Poskytovatele, k jejichž řízení má Zákazník řidičské oprávnění, neomezený počet výpůjček a neomezený počet ujetých kilometrů.</p>
<p>4.3 V ceně Předplatného je u každé Výpůjčky z předplatného zapůjčení jezdecké výbavy pro řidiče a spolujezdce v rozsahu nabízeném u rezervace a podle dostupnosti velikostí.</p>
<p>4.4 V ceně Předplatného nejsou: pohonné hmoty; náhrada škod, spoluúčast a smluvní pokuty podle Nájemních podmínek; pokuty a poplatky uložené orgány veřejné moci; přistavení a odvoz motocyklu na adresu, za které Zákazník hradí základní poplatek podle ceníku a zvýhodněnou cenu {{delivery_km_rate}} Kč za kilometr; další služby, které jsou u rezervace označeny jako placené; samostatné výpůjčky výbavy bez motocyklu; zboží z e‑shopu.</p>
<p>4.5 Otevře‑li Poskytovatel novou pobočku, vztahuje se na ni Předplatné podle jejího typu.</p>
<p>4.6 <strong>Přistavení a odvoz.</strong> Po dobu trvání smlouvy má Zákazník u všech svých výpůjček motocyklu — z předplatného i za Běžnou cenu — nárok na zvýhodněnou cenu přistavení a odvozu podle čl. 4.1 a může si přistavení a odvoz objednat i z poboček samoobslužných, ze kterých je jinak Poskytovatel nenabízí. Přistavení a odvoz se poskytují pouze na adresy na území České republiky a v časech nabízených rezervačním systémem.</p>
<h2>5. Pravidla čerpání</h2>
<p>5.1 Zákazník rezervuje běžným postupem na webu nebo v aplikaci po přihlášení ke svému Zákaznickému účtu.</p>
<p>5.2 <strong>Délka výpůjčky.</strong> Do délky se počítá každý kalendářní den od dne převzetí do dne vrácení včetně.</p>
<p>5.3 <strong>Povinná pauza.</strong> Mezi dnem vrácení jedné Výpůjčky z předplatného a dnem převzetí následující musí uplynout nejméně {{pause_days}} celých kalendářních dnů. Pauza se počítá ode dne skutečného vrácení; u výpůjčky, která dosud neskončila, ode dne plánovaného vrácení a po skutečném vrácení se přepočítá. Vrátí‑li Zákazník motocykl dříve, začíná pauza dříve; vrátí‑li jej později, posouvá se. Pauza platí pro všechny pobočky a motocykly.</p>
<p>5.4 V době pauzy si Zákazník může půjčit motocykl za Běžnou cenu; taková výpůjčka se do pauzy nezapočítává a pauzu neprodlužuje.</p>
<p>5.5 <strong>Počet rezervací.</strong> Zákazník může mít současně nejvýše {{max_future_bookings}} budoucí Výpůjčky z předplatného a v téže době půjčený jen jeden motocykl.</p>
<p>5.6 <strong>Platnost.</strong> Celá výpůjčka musí spadat do doby trvání smlouvy.</p>
<p>5.7 <strong>Nevyužitá rezervace.</strong> Nepřevezme‑li Zákazník motocykl, nebo zruší‑li rezervaci později než 48 hodin před jejím začátkem, počítá se povinná pauza tak, jako by se výpůjčka uskutečnila (ode dne jejího plánovaného vrácení). Jiný postih z tohoto důvodu Poskytovatel neuplatní.</p>
<p>5.8 <strong>Pozdní vrácení.</strong> Vedle následků podle Nájemních podmínek se o dobu prodlení posouvá povinná pauza. Dostane‑li se tím do rozporu s další rezervací Zákazníka, Poskytovatel jej o tom vyrozumí a nabídne mu bezplatný přesun rezervace, její bezplatné zrušení, nebo její ponechání za Běžnou cenu. Nezvolí‑li Zákazník žádnou možnost nejpozději 24 hodin před začátkem dotčené rezervace, rezervace se bezplatně ruší.</p>
<p>5.9 <strong>Úpravy rezervací.</strong> Výpůjčku z předplatného lze měnit za podmínek Nájemních podmínek, pokud i po změně splňuje pravidla Tarifu. Část, která pravidla Tarifu přesahuje, lze sjednat jen za Běžnou cenu.</p>
<p>5.10 Nesplňuje‑li požadovaná rezervace pravidla Tarifu, rezervační systém Zákazníkovi sdělí důvod a nabídne mu výpůjčku za Běžnou cenu. Nájem za Běžnou cenu vzniká jen tehdy, pokud jej Zákazník výslovně potvrdí.</p>
<p>5.11 Zákazník nesmí pravidla čerpání obcházet, zejména zakládáním více Zákaznických účtů nebo čerpáním ve prospěch jiné osoby.</p>
<h2>6. Cena a platební podmínky</h2>
<p>6.1 Cena Předplatného za Období činí {{price_period}} Kč. Poskytovatel není plátcem DPH.</p>
<p>6.2 Zákazník zvolil úhradu: <strong>{{billing_label}}</strong>.</p>
<p class="sub" data-only="annual">a) <em>Jednorázově</em> — cena za Období po slevě {{annual_discount_pct}} % je splatná při uzavření smlouvy, a to platební kartou, bankovním převodem nebo kryptoměnou.</p>
<p class="sub" data-only="monthly">b) <em>Ve splátkách</em> — cena za Období je rozložena do 12 měsíčních splátek po {{price_monthly}} Kč, hrazených výhradně platební kartou. První splátka je splatná při uzavření smlouvy, každá další téhož dne každého následujícího měsíce; nemá‑li měsíc takový den, posledního dne měsíce.</p>
<p>6.3 <strong>Souhlas s opakovanými platbami.</strong> Platí‑li Zákazník platební kartou, souhlasí s tím, aby Poskytovatel prostřednictvím poskytovatele platebních služeb strhával z karty uložené Zákazníkem splátky ceny a při obnovení smlouvy podle čl. 8 cenu, případně splátky ceny, dalšího Období. Kartu může Zákazník kdykoli změnit ve svém Zákaznickém účtu. Údaje o kartě Poskytovatel neuchovává.</p>
<p>6.4 <strong>Cena se sjednává za Období jako celek.</strong> Zákazník bere na vědomí, že provoz poboček je sezónní a že mimo motocyklovou sezónu (zpravidla od listopadu do března) mohou být pobočky uzavřeny nebo v omezeném provozu. Cena je stanovena s ohledem na to; splátky jsou rozložením ceny za celé Období, nikoli úhradou za jednotlivé měsíce, a z důvodu sezónní uzavírky ani menšího rozsahu čerpání se nesnižují.</p>
<p>6.5 Doklady o zaplacení vystavuje Poskytovatel elektronicky a zasílá je na e‑mail Zákazníka; Zákazník s tím souhlasí.</p>
<p>6.6 Po dobu běžícího Období se cena nemění.</p>
<p data-only="annual">6.7 <strong>Kryptoměna.</strong> Kryptoměnou lze uhradit jen jednorázovou úhradu. Cena je určena v korunách českých; množství kryptoměny se stanoví kurzem sděleným Zákazníkovi při platbě. Vrací‑li Poskytovatel platbu přijatou v kryptoměně, vrací ji v téže kryptoměně v množství odpovídajícím vracené části ceny přepočtené kurzem původní platby.</p>
<h2>7. Prodlení Zákazníka</h2>
<p>7.1 Nepodaří‑li se splátku z karty strhnout, Poskytovatel Zákazníka bez zbytečného odkladu vyrozumí a pokus opakuje. Zákazník je povinen splátku uhradit, případně kartu aktualizovat.</p>
<p>7.2 Po dobu prvních 30 dnů prodlení může Zákazník Předplatné nadále čerpat.</p>
<p>7.3 Trvá‑li prodlení déle než 30 dnů a byl‑li Zákazník nejméně třikrát upomenut, může Poskytovatel čerpání Předplatného pozastavit. Po dobu pozastavení nelze vytvářet nové Výpůjčky z předplatného a dosud nezahájené se ruší vždy 24 hodin před svým začátkem, není‑li do té doby dluh uhrazen. Pozastavení neprodlužuje Období a nezbavuje Zákazníka povinnosti hradit další splátky.</p>
<p>7.4 Uhradí‑li Zákazník všechny splatné splátky, čerpání se obnoví.</p>
<p>7.5 Neuhradí‑li Zákazník splatné splátky ani do 30 dnů od pozastavení, ztrácí výhodu splátek a Poskytovatel je oprávněn požadovat zaplacení všech zbývajících splátek ceny za běžící Období najednou, a to do 15 dnů od doručení výzvy. Po úplném zaplacení se čerpání obnoví do konce Období.</p>
<p>7.6 Po dobu prodlení náleží Poskytovateli úrok z prodlení v zákonné výši.</p>
<p>7.7 Při jednorázové úhradě nabývá smlouva účinnosti až zaplacením; není‑li cena zaplacena do 7 dnů od objednávky, objednávka zaniká.</p>
<h2>8. Doba trvání a obnovení</h2>
<p>8.1 Smlouva se uzavírá na dobu určitou v délce jednoho Období a nabývá účinnosti Dnem aktivace.</p>
<p>8.2 <strong>Automatické obnovení.</strong> Neoznámí‑li Zákazník nejpozději poslední den Období, že o pokračování nemá zájem, prodlužuje se smlouva za podmínky podle čl. 8.4 o další Období, a to i opakovaně. Obnovení může Zákazník kdykoli vypnout ve svém Zákaznickém účtu („Spravovat předplatné“) nebo e‑mailem na info@motogo24.cz; vypnutí nemá vliv na běžící Období.</p>
<p>8.3 Poskytovatel Zákazníka upozorní e‑mailem nejméně 30 dnů a znovu 7 dnů před koncem Období na blížící se obnovení, na možnost je odmítnout a na cenu pro další Období. Cenou dalšího Období je cena Tarifu podle ceníku platného v den odeslání prvního upozornění. Neodešle‑li Poskytovatel první upozornění včas, smlouva se neprodlužuje.</p>
<p>8.4 Obnovení nastává zaplacením první platby dalšího Období. Při platbě kartou strhne Poskytovatel první den nového Období z uložené karty cenu dalšího Období, při úhradě ve splátkách jeho první splátku; částku a den stržení Zákazníkovi předem sdělí v upozorněních podle čl. 8.3. Nepodaří‑li se platbu strhnout ani do 3 dnů, smlouva se neobnovuje a končí uplynutím dosavadního Období; Zákazníkovi z toho nevzniká žádný dluh. Při jednorázové úhradě bankovním převodem nebo kryptoměnou se smlouva obnovuje zaplacením ceny dalšího Období na základě výzvy Poskytovatele; není‑li cena zaplacena do konce Období, smlouva uplynutím Období končí bez dluhu. Po obnovení při úhradě ve splátkách pokračují měsíční splátky a platí pro ně čl. 7.</p>
<p>8.5 Pro další Období může Zákazník zvolit jiný Tarif, včetně nižšího, i jiný způsob úhrady.</p>
<h2>9. Změna Tarifu</h2>
<p>9.1 Na vyšší Tarif může Zákazník přejít kdykoli ve svém Zákaznickém účtu. Změna je účinná zaplacením doplatku.</p>
<p>9.2 Doplatkem je rozdíl mezi cenou vyššího a dosavadního Tarifu za zbývající část Období, určený poměrně podle dnů. Při úhradě ve splátkách hradí Zákazník jednorázově poměrný rozdíl za zbytek již zaplaceného měsíce a od nejbližší splátky splátku vyššího Tarifu.</p>
<p>9.3 Změnou Tarifu se délka Období nemění. Parametry vyššího Tarifu platí pro rezervace vytvořené nebo změněné po účinnosti změny.</p>
<p>9.4 Na nižší Tarif lze přejít jen s účinností od dalšího Období (čl. 8.5).</p>
<h2>10. Právo spotřebitele odstoupit od smlouvy do 14 dnů</h2>
<p>10.1 Zákazník, který je spotřebitelem, může od této smlouvy odstoupit bez udání důvodu do 14 dnů ode dne jejího uzavření.</p>
<p>10.2 Odstoupit lze v Zákaznickém účtu („Spravovat předplatné“ → „Odstoupit od smlouvy“), e‑mailem na info@motogo24.cz nebo písemně na adresu sídla Poskytovatele; lze použít vzorový formulář v příloze. Lhůta je zachována, je‑li odstoupení odesláno v její poslední den.</p>
<p>10.3 Zákazník může při uzavření smlouvy nebo kdykoli později výslovně požádat, aby mu Poskytovatel umožnil čerpat Předplatné již před uplynutím lhůty pro odstoupení. Nepožádá‑li o to, lze první Výpůjčku z předplatného zahájit nejdříve patnáctým dnem ode dne uzavření smlouvy (rezervace na tento a pozdější termíny může vytvářet ihned); běh Období tím není dotčen. Odstoupí‑li Zákazník, který o dřívější čerpání požádal, uhradí Poskytovateli poměrnou část ceny za dobu ode dne této žádosti do dne odstoupení, která se rovná ceně za Období vynásobené podílem počtu těchto dnů a počtu dnů Období; probíhá‑li v den odstoupení Výpůjčka z předplatného, počítá se tato doba až do dne vrácení motocyklu. Zákazníkovi, který o dřívější čerpání nepožádal, vrátí Poskytovatel všechny přijaté platby.</p>
<p>10.4 Vracené platby vrátí Poskytovatel do 14 dnů od odstoupení stejným způsobem, jakým je přijal (u kryptoměny podle čl. 6.7), bez jakýchkoli poplatků.</p>
<p>10.5 Odstoupením se ruší všechny dosud nezahájené Výpůjčky z předplatného.</p>
<p>10.6 Na jednotlivé nájemní smlouvy sjednané na určitý termín se právo odstoupit podle tohoto článku nevztahuje; zrušení rezervace se řídí Nájemními podmínkami.</p>
<h2>11. Ukončení smlouvy</h2>
<p>11.1 Smlouva končí uplynutím Období, pokud se podle čl. 8 neobnoví.</p>
<p>11.2 Smlouvu lze kdykoli ukončit dohodou. Z vážných důvodů na straně Zákazníka (zejména dlouhodobá nemoc nebo pozbytí řidičského oprávnění) může Poskytovatel na jeho žádost souhlasit s předčasným ukončením nebo s přerušením Předplatného; na takový postup není právní nárok.</p>
<p>11.3 Poskytovatel může od smlouvy odstoupit, poruší‑li ji Zákazník podstatným způsobem, zejména pokud</p>
<p class="sub">a) užije motocykl způsobem, který Nájemní podmínky označují za hrubé porušení (například řízení pod vlivem alkoholu nebo jiné návykové látky, přenechání motocyklu jiné osobě, nevrácení motocyklu),</p>
<p class="sub">b) obchází pravidla čerpání nebo uvede nepravdivé údaje o své osobě či řidičském oprávnění,</p>
<p class="sub">c) je déle než 30 dnů po výzvě v prodlení s úhradou škody nebo jiného dluhu z nájemní smlouvy.</p>
<p>11.4 Odstoupí‑li Poskytovatel podle čl. 11.3, vrátí Zákazníkovi poměrnou část předem zaplacené ceny připadající na dobu po účinnosti odstoupení; je oprávněn započíst proti ní své splatné pohledávky za Zákazníkem.</p>
<p>11.5 Zákazník může od smlouvy odstoupit, poruší‑li ji Poskytovatel podstatným způsobem, zejména neumožní‑li mu v období od 1. dubna do 31. října z důvodů na své straně po dobu delší než 30 po sobě jdoucích dnů čerpat Předplatné na žádné pobočce zahrnuté v Tarifu. Poskytovatel mu v takovém případě vrátí poměrnou část ceny připadající na dobu po účinnosti odstoupení a Zákazník není povinen hradit další splátky.</p>
<p>11.6 Ukončením smlouvy nezanikají práva a povinnosti z již uskutečněných výpůjček.</p>
<h2>12. Dostupnost a provoz</h2>
<p>12.1 Poskytovatel může provoz poboček omezit nebo přerušit z důvodu sezónní uzavírky, údržby, nepříznivého počasí nebo okolností, které nemůže ovlivnit. Termíny plánovaných uzavírek zveřejňuje na webu a v aplikaci.</p>
<p>12.2 Zruší‑li Poskytovatel potvrzenou Výpůjčku z předplatného z důvodů na své straně, nabídne Zákazníkovi náhradní motocykl nebo termín; taková rezervace se do povinné pauzy nezapočítává.</p>
<p>12.3 Poskytovatel neodpovídá za to, že Zákazník Předplatné nevyužije nebo je využije v menším rozsahu, než zamýšlel.</p>
<h2>13. Změna podmínek</h2>
<p>13.1 Poskytovatel může tuto smlouvu v přiměřeném rozsahu změnit, vyžádá‑li si to změna právních předpisů, technické nebo provozní změny služby nebo rozšíření sítě poboček. Cenu za běžící Období a parametry Tarifu v neprospěch Zákazníka během Období měnit nelze.</p>
<p>13.2 Změnu oznámí Zákazníkovi e‑mailem nejméně 30 dnů před její účinností. Zákazník ji může odmítnout a smlouvu ke dni účinnosti změny vypovědět; Poskytovatel mu pak vrátí poměrnou část ceny připadající na dobu po ukončení a Zákazník není povinen hradit další splátky.</p>
<h2>14. Osobní údaje</h2>
<p>Poskytovatel zpracovává osobní údaje Zákazníka pro účely uzavření a plnění této smlouvy, vedení Zákaznického účtu, vyúčtování a plnění zákonných povinností. Platby kartou zpracovává poskytovatel platebních služeb. Podrobnosti včetně práv Zákazníka obsahují Zásady zpracování osobních údajů zveřejněné na www.motogo24.cz.</p>
<h2>15. Reklamace a řešení sporů</h2>
<p>15.1 Reklamace a stížnosti lze uplatnit e‑mailem na info@motogo24.cz nebo písemně na adrese sídla; Poskytovatel je vyřídí nejpozději do 30 dnů.</p>
<p>15.2 Spotřebitel má právo na mimosoudní řešení sporu u České obchodní inspekce, Štěpánská 567/15, 120 00 Praha 2, www.coi.cz, adr.coi.cz. Česká obchodní inspekce je zároveň orgánem dozoru.</p>
<h2>16. Závěrečná ustanovení</h2>
<p>16.1 Smlouva se řídí právem České republiky; spotřebitel s bydlištěm v jiném členském státě Evropské unie tím není zbaven ochrany, kterou mu poskytují kogentní předpisy jeho státu.</p>
<p>16.2 Smlouva je uzavřena elektronicky okamžikem, kdy Zákazník odešle objednávku s potvrzením, že se s touto smlouvou seznámil a souhlasí s ní, a kdy Poskytovatel obdrží první platbu. Poskytovatel smlouvu uchovává a zasílá ji Zákazníkovi e‑mailem v textové podobě; Zákazník ji má k dispozici i ve svém Zákaznickém účtu.</p>
<p>16.3 Smlouva se uzavírá v českém jazyce; případný překlad má jen informativní povahu.</p>
<p>16.4 Je‑li tato smlouva v rozporu s Nájemními podmínkami, má přednost tato smlouva, pokud jde o cenu a pravidla čerpání Předplatného; v ostatním mají přednost Nájemní podmínky.</p>
<p>16.5 Je‑li některé ustanovení neplatné nebo neúčinné, nedotýká se to ostatních ustanovení.</p>
<p>16.6 Strany si doručují e‑mailem na adresy uvedené v čl. 1; Zákazník je povinen udržovat své kontaktní údaje v Zákaznickém účtu aktuální.</p>
<p>V {{contract_place}} dne {{contract_date}} · MotoGo24 s.r.o. · {{customer_name}} (souhlas udělen elektronicky {{consent_at}})</p>
<h2>Příloha — Poučení o právu odstoupit a vzorový formulář</h2>
<p><strong>Poučení.</strong> Do 14 dnů ode dne uzavření smlouvy máte právo od ní odstoupit bez udání důvodu. O odstoupení nás informujte jednoznačným prohlášením — v Zákaznickém účtu, e‑mailem na info@motogo24.cz nebo dopisem na adresu MotoGo24 s.r.o., Mezná 9, 393 01 Mezná. Stačí, když je odešlete před uplynutím lhůty. Po odstoupení vám bez zbytečného odkladu, nejpozději do 14 dnů, vrátíme všechny přijaté platby stejným způsobem, jakým jste je uhradili. Pokud jste výslovně požádali o čerpání už během této lhůty, snížíme vracenou částku o poměrnou část ceny za dobu od vaší žádosti do odstoupení.</p>
<p><strong>Vzorový formulář.</strong> „Adresát: MotoGo24 s.r.o., Mezná 9, 393 01 Mezná, info@motogo24.cz. Oznamuji, že tímto odstupuji od smlouvy o předplatném MotoGo24 č. … uzavřené dne … . Jméno a příjmení: … Adresa: … Datum: … Podpis (jen při zaslání v listinné podobě): …“</p>$mgc$, true, 1),
  ('subscription_amendment', 'Dodatek ke smlouvě o předplatném (vyšší tarif)', $mga$<h1>DODATEK ke smlouvě o předplatném MotoGo24</h1>
<p>č. {{subscription_number}} — dodatek ze dne {{amendment_date}}</p>
<h2>1. Smluvní strany</h2>
<p><strong>Poskytovatel:</strong> MotoGo24 s.r.o., IČO 29909864, se sídlem Mezná 9, 393 01 Mezná, zapsaná v obchodním rejstříku vedeném Krajským soudem v Českých Budějovicích, oddíl C, vložka 36876; není plátcem DPH; e‑mail info@motogo24.cz, tel. +420 774 256 271.</p>
<p><strong>Zákazník:</strong> {{customer_name}}, nar. {{customer_birth_date}}, bytem {{customer_address}}, e‑mail {{customer_email}}.</p>
<h2>2. Změna Tarifu</h2>
<p>2.1 Zákazník přechází podle čl. 9 smlouvy o předplatném č. {{subscription_number}} z Tarifu {{previous_plan_name}} na vyšší Tarif <strong>{{plan_name}}</strong>. Změna je účinná dnem {{effective_date}}, kdy Poskytovatel obdržel doplatek.</p>
<p>2.2 Parametry Tarifu od účinnosti změny:</p>
<table class="info-table"><tr><th>Parametr</th><th>Hodnota</th></tr><tr><td>Tarif</td><td>{{plan_name}}</td></tr><tr><td>Nejdelší jedna výpůjčka</td><td>{{max_rental_days}} dní</td></tr><tr><td>Povinná pauza mezi výpůjčkami</td><td>{{pause_days}} dní</td></tr><tr><td>Pobočky</td><td>{{branches_label}}</td></tr><tr><td>Nejvýše současně vedených budoucích rezervací</td><td>{{max_future_bookings}}</td></tr><tr><td>Přistavení a odvoz motocyklu (jen v České republice)</td><td>základní poplatek podle ceníku + {{delivery_km_rate}} Kč za kilometr</td></tr></table>
<h2>3. Cena</h2>
<p>3.1 Doplatek za zbývající část Období (do {{period_end}}) činí {{upgrade_amount}} Kč a byl uhrazen dne {{effective_date}}.</p>
<p>3.2 Cena Tarifu {{plan_name}} za Období činí {{price_period}} Kč; při úhradě ve splátkách činí další splátky {{price_monthly}} Kč měsíčně. Délka Období se změnou Tarifu nemění.</p>
<h2>4. Závěrečná ustanovení</h2>
<p>4.1 Parametry vyššího Tarifu platí pro rezervace vytvořené nebo změněné po účinnosti změny. Ostatní ujednání smlouvy o předplatném zůstávají beze změny.</p>
<p>4.2 Dodatek je uzavřen elektronicky okamžikem, kdy Zákazník změnu Tarifu ve svém Zákaznickém účtu potvrdil a Poskytovatel obdržel doplatek. Poskytovatel dodatek uchovává a zasílá jej Zákazníkovi e‑mailem.</p>
<p>V {{contract_place}} dne {{amendment_date}} · MotoGo24 s.r.o. · {{customer_name}} (souhlas udělen elektronicky)</p>$mga$, true, 1),
  ('rental_contract_subscription_note', 'Nájemní smlouva — úprava ceny u výpůjčky z předplatného', $mgn$<div class="subscription-note" style="border:1px solid #1a8a18;border-radius:6px;padding:8px 10px;margin:10px 0;font-size:12px">
<p style="margin:0 0 4px"><strong>Výpůjčka z předplatného MotoGo24</strong> — tarif {{sub_plan_name}}, smlouva o předplatném č. {{sub_number}}.</p>
<p style="margin:0 0 4px">Nájemné za motocykl a půjčovné za výbavu v rozsahu tarifu ({{sub_covered_days}} dní) je <strong>hrazeno předplatným — 0 Kč</strong>.</p>
<p style="margin:0 0 4px">Dny nad rámec tarifu: {{sub_extra_days}} — {{sub_extra_price}} Kč (běžná cena). Přistavení a odvoz: {{delivery_fee}} Kč (zvýhodněná sazba předplatitele). Další placené služby: {{extras_price}} Kč.</p>
<p style="margin:0"><strong>Celkem k úhradě za tuto výpůjčku: {{total_price}} Kč.</strong> Ostatní ujednání nájemní smlouvy a obchodních podmínek platí beze změny.</p>
</div>$mgn$, true, 1)
ON CONFLICT (type) DO NOTHING;
