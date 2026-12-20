// ===== _shared/subscription/contract-text-a.ts =====
// Smlouva o předplatném MotoGo24 — VESTAVĚNÁ kopie textu (čl. 1–5) pro případ, že v document_templates chybí řádek
// `subscription_contract` (potvrzení koupě nikdy neodchází bez smlouvy — P13 A6). Text = P5a + P5b, shodný se šablonou
// v sql-navrhy/p17_smlouvy.sql po úpravě 20261217b_sub_contract_template_vars.sql (test hlídá shodu). Provozovatel je v textu DOSLOVA.
// Odstavce s `data-only="annual|monthly"` se tisknou jen u dané úhrady (docs.ts). NEUPRAVOVAT ručně jen na jednom místě.
export const CONTRACT_HTML_A = `<h1>SMLOUVA O PŘEDPLATNÉM MotoGo24</h1>
<p>č. {{subscription_number}}</p>
<p>uzavřená podle § 1746 odst. 2 zákona č. 89/2012 Sb., občanský zákoník, prostředky komunikace na dálku</p>
<h2>1. Smluvní strany</h2>
<p><strong>Poskytovatel:</strong> MotoGo24 s.r.o., IČO 29909864, se sídlem Mezná 9, 393 01 Mezná, zapsaná v obchodním rejstříku vedeném Krajským soudem v Českých Budějovicích, oddíl C, vložka 36876; není plátcem DPH; e‑mail info@motogo24.cz, tel. +420 774 256 271, datová schránka 2xfihrd.</p>
<p><strong>Zákazník:</strong> {{customer_name}}, datum narození {{customer_dob}}, trvalé bydliště {{customer_address}}, e‑mail {{customer_email}}, tel. {{customer_phone}};<br>číslo OP/pasu {{customer_id_number}}, platnost do {{customer_id_expiry}}; číslo ŘP {{customer_license}}, skupina {{customer_license_group}}, platnost do {{customer_license_expiry}}.</p>
<h2>2. Výklad pojmů</h2>
<p>2.1 <strong>Předplatné</strong> — oprávnění Zákazníka po dobu trvání této smlouvy opakovaně uzavírat s Poskytovatelem nájemní smlouvy k motocyklům, aniž by za jednotlivou výpůjčku hradil nájemné, v rozsahu a za podmínek sjednaného Tarifu.</p>
<p>2.2 <strong>Tarif</strong> — {{plan_name}} s parametry podle čl. 4.</p>
<p>2.3 <strong>Den aktivace</strong> — den, kdy Poskytovatel obdržel první platbu (první splátku, nebo celou cenu za Období).</p>
<p>2.4 <strong>Období</strong> — {{period_months}} po sobě jdoucích měsíců počínaje Dnem aktivace; každé další Období na předchozí bezprostředně navazuje.</p>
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
<table class="info-table"><tr><th>Parametr</th><th>Hodnota</th></tr><tr><td>Tarif</td><td>{{plan_name}}</td></tr><tr><td>Nejdelší jedna výpůjčka</td><td>{{max_rental_days}} dní</td></tr><tr><td>Povinná pauza mezi výpůjčkami</td><td>{{pause_days}} dní</td></tr><tr><td>Pobočky</td><td>{{branches_label}}</td></tr><tr><td>Přistavení a odvoz motocyklu (jen v České republice)</td><td>{{delivery_base_fee_label}} + {{delivery_km_rate}} Kč za kilometr{{self_service_delivery_text}}</td></tr><tr><td>Nadcházejících rezervací najednou (nejvýše)</td><td>{{max_future_bookings}}</td></tr><tr><td>Motocyklů půjčených současně</td><td>1</td></tr></table>
<p>4.2 Předplatné zahrnuje všechny motocykly z nabídky Poskytovatele, k jejichž řízení má Zákazník řidičské oprávnění, neomezený počet výpůjček a neomezený počet ujetých kilometrů.</p>
<p>4.3 V ceně Předplatného je u každé Výpůjčky z předplatného zapůjčení jezdecké výbavy pro řidiče a spolujezdce v rozsahu nabízeném u rezervace a podle dostupnosti velikostí.</p>
<p>4.4 V ceně Předplatného nejsou: pohonné hmoty; náhrada škod, spoluúčast a smluvní pokuty podle Nájemních podmínek; pokuty a poplatky uložené orgány veřejné moci; přistavení a odvoz motocyklu na adresu, za které Zákazník hradí {{delivery_base_fee_label}} a zvýhodněnou cenu {{delivery_km_rate}} Kč za kilometr; další služby, které jsou u rezervace označeny jako placené; samostatné výpůjčky výbavy bez motocyklu; zboží z e‑shopu.</p>
<p>4.5 Otevře‑li Poskytovatel novou pobočku, vztahuje se na ni Předplatné podle jejího typu.</p>
<p>4.6 <strong>Přistavení a odvoz.</strong> Po dobu trvání smlouvy má Zákazník u všech svých výpůjček motocyklu — z předplatného i za Běžnou cenu — nárok na zvýhodněnou cenu přistavení a odvozu podle čl. 4.1{{self_service_delivery_clause}}. Přistavení a odvoz se poskytují pouze na adresy na území České republiky a v časech nabízených rezervačním systémem.</p>
<h2>5. Pravidla čerpání</h2>
<p>5.1 Zákazník rezervuje běžným postupem na webu nebo v aplikaci po přihlášení ke svému Zákaznickému účtu.</p>
<p>5.2 <strong>Délka výpůjčky.</strong> Do délky se počítá každý kalendářní den od dne převzetí do dne vrácení včetně.</p>
<p>5.3 <strong>Povinná pauza.</strong> Mezi dnem vrácení jedné Výpůjčky z předplatného a dnem převzetí následující musí uplynout nejméně {{pause_days}} celých kalendářních dnů. Pauza se počítá ode dne skutečného vrácení; u výpůjčky, která dosud neskončila, ode dne plánovaného vrácení a po skutečném vrácení se přepočítá. Vrátí‑li Zákazník motocykl dříve, začíná pauza dříve; vrátí‑li jej později, posouvá se. Pauza platí pro všechny pobočky a motocykly.</p>
<p>5.4 V době pauzy si Zákazník může půjčit motocykl za Běžnou cenu; taková výpůjčka se do pauzy nezapočítává a pauzu neprodlužuje.</p>
<p>5.5 <strong>Nadcházející rezervace najednou.</strong> Zákazník může mít najednou nejvýše {{max_future_bookings}} nadcházející Výpůjčky z předplatného a v téže době půjčený jen jeden motocykl.</p>
<p>5.6 <strong>Platnost.</strong> Celá výpůjčka musí spadat do doby trvání smlouvy.</p>
<p>5.7 <strong>Nevyužitá rezervace.</strong> Nepřevezme‑li Zákazník motocykl, nebo zruší‑li rezervaci později než {{late_cancel_hours}} hodin před jejím začátkem, počítá se povinná pauza tak, jako by se výpůjčka uskutečnila (ode dne jejího plánovaného vrácení). Jiný postih z tohoto důvodu Poskytovatel neuplatní.</p>
<p>5.8 <strong>Pozdní vrácení.</strong> Vedle následků podle Nájemních podmínek se o dobu prodlení posouvá povinná pauza. Dostane‑li se tím do rozporu s další rezervací Zákazníka, Poskytovatel jej o tom vyrozumí a nabídne mu bezplatný přesun rezervace, její bezplatné zrušení, nebo její ponechání za Běžnou cenu. Nezvolí‑li Zákazník žádnou možnost nejpozději {{booking_cancel_hours}} hodin před začátkem dotčené rezervace, rezervace se bezplatně ruší.</p>
<p>5.9 <strong>Úpravy rezervací.</strong> Výpůjčku z předplatného lze měnit za podmínek Nájemních podmínek, pokud i po změně splňuje pravidla Tarifu. Část, která pravidla Tarifu přesahuje, lze sjednat jen za Běžnou cenu.</p>
<p>5.10 Nesplňuje‑li požadovaná rezervace pravidla Tarifu, rezervační systém Zákazníkovi sdělí důvod a nabídne mu výpůjčku za Běžnou cenu. Nájem za Běžnou cenu vzniká jen tehdy, pokud jej Zákazník výslovně potvrdí.</p>
<p>5.11 Zákazník nesmí pravidla čerpání obcházet, zejména zakládáním více Zákaznických účtů nebo čerpáním ve prospěch jiné osoby.</p>`;
