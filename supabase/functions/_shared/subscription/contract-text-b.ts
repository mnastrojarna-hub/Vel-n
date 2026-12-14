// ===== _shared/subscription/contract-text-b.ts =====
// Smlouva o předplatném MotoGo24 — VESTAVĚNÁ kopie textu (čl. 6–10) pro případ, že v document_templates chybí řádek
// `subscription_contract` (potvrzení koupě nikdy neodchází bez smlouvy — P13 A6). Text = P5a + P5b, shodný se šablonou
// v sql-navrhy/p17_smlouvy.sql (generováno jedním skriptem; test hlídá shodu). Provozovatel je v textu DOSLOVA.
// Odstavce s `data-only="annual|monthly"` se tisknou jen u dané úhrady (docs.ts). NEUPRAVOVAT ručně jen na jednom místě.
export const CONTRACT_HTML_B = `<h2>6. Cena a platební podmínky</h2>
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
<p>10.6 Na jednotlivé nájemní smlouvy sjednané na určitý termín se právo odstoupit podle tohoto článku nevztahuje; zrušení rezervace se řídí Nájemními podmínkami.</p>`
