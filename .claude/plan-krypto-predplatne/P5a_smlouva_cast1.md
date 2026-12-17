# P5a — Smlouva o předplatném MotoGo24 (návrh textu, část 1: čl. 1–8)

Návrh k revizi advokátem (poznámky pro něj jsou v P5b §C). Uloží se jako šablona `document_templates.type='subscription_contract'` (česká verze závazná, překlady informativní). Provozovatel je v textu DOSLOVA (pravidlo repa pro smluvní texty). Proměnné `{{…}}` plní `generate-document` z řádku `subscriptions` (kopie parametrů v okamžiku uzavření) a z profilu zákazníka — seznam v P5b §B.

---

## SMLOUVA O PŘEDPLATNÉM MotoGo24
č. {{subscription_number}}

uzavřená podle § 1746 odst. 2 zákona č. 89/2012 Sb., občanský zákoník, prostředky komunikace na dálku

### 1. Smluvní strany
**Poskytovatel:** MotoGo24 s.r.o., IČO 29909864, se sídlem Mezná 9, 393 01 Mezná, zapsaná v obchodním rejstříku vedeném Krajským soudem v Českých Budějovicích, oddíl C, vložka 36876; není plátcem DPH; e‑mail info@motogo24.cz, tel. +420 774 256 271, datová schránka 2xfihrd.
**Zákazník:** {{customer_name}}, nar. {{customer_birth_date}}, bytem {{customer_address}}, e‑mail {{customer_email}}, tel. {{customer_phone}}.

### 2. Výklad pojmů
2.1 **Předplatné** — oprávnění Zákazníka po dobu trvání této smlouvy opakovaně uzavírat s Poskytovatelem nájemní smlouvy k motocyklům, aniž by za jednotlivou výpůjčku hradil nájemné, v rozsahu a za podmínek sjednaného Tarifu.
2.2 **Tarif** — {{plan_name}} s parametry podle čl. 4.
2.3 **Den aktivace** — den, kdy Poskytovatel obdržel první platbu (první splátku, nebo celou cenu za Období).
2.4 **Období** — 12 po sobě jdoucích měsíců počínaje Dnem aktivace; každé další Období na předchozí bezprostředně navazuje.
2.5 **Výpůjčka z předplatného** — nájem motocyklu sjednaný rezervací, při které Zákazník čerpá Předplatné.
2.6 **Nájemní podmínky** — všeobecné obchodní podmínky Poskytovatele pro pronájem motocyklů ve znění účinném v den vytvoření rezervace a nájemní smlouva uzavíraná ke každé výpůjčce.
2.7 **Samoobslužná pobočka / pobočka s obsluhou** — typ pobočky uvedený u každé pobočky na webu www.motogo24.cz a v aplikaci MotoGo24.
2.8 **Běžná cena** — cena podle ceníku Poskytovatele platného v den vytvoření rezervace.
2.9 **Zákaznický účet** — účet Zákazníka na webu a v aplikaci, pod kterým bylo Předplatné zakoupeno.

### 3. Předmět smlouvy
3.1 Poskytovatel se zavazuje umožnit Zákazníkovi po dobu trvání smlouvy čerpat Předplatné a Zákazník se zavazuje zaplatit cenu podle čl. 6.
3.2 Ke každé Výpůjčce z předplatného se uzavírá samostatná nájemní smlouva, která se řídí Nájemními podmínkami. Od běžného nájmu se liší pouze tím, že nájemné za motocykl a půjčovné za výbavu podle čl. 4.3 činí 0 Kč. Všechny ostatní povinnosti nájemce — zejména doložení totožnosti a řidičského oprávnění, převzetí a vrácení, péče o motocykl, odpovědnost za škodu a spoluúčast, smluvní pokuty a úhrada pokut a poplatků — platí beze změny.
3.3 Předplatné opravňuje k rezervaci podle aktuální dostupnosti. Nezakládá nárok na určitý motocykl, termín ani pobočku; rezervace vzniká až jejím potvrzením v rezervačním systému.
3.4 Předplatné je vázáno na osobu Zákazníka a jeho Zákaznický účet a je nepřenosné. Výpůjčku z předplatného smí sjednat a motocykl při ní řídit pouze Zákazník.
3.5 Zákazník může mít v téže době jen jedno Předplatné.

### 4. Tarif
4.1 Sjednané parametry:
| Parametr | Hodnota |
|---|---|
| Tarif | {{plan_name}} |
| Nejdelší jedna výpůjčka | {{max_rental_days}} dní |
| Povinná pauza mezi výpůjčkami | {{pause_days}} dní |
| Pobočky | {{branches_label}} |
| Přistavení a odvoz motocyklu (jen v České republice) | základní poplatek podle ceníku + {{delivery_km_rate}} Kč za kilometr; i ze samoobslužných poboček |
| Nejvýše současně vedených budoucích rezervací | {{max_future_bookings}} |
| Motocyklů půjčených současně | 1 |
4.2 Předplatné zahrnuje všechny motocykly z nabídky Poskytovatele, k jejichž řízení má Zákazník řidičské oprávnění, neomezený počet výpůjček a neomezený počet ujetých kilometrů.
4.3 V ceně Předplatného je u každé Výpůjčky z předplatného zapůjčení jezdecké výbavy pro řidiče a spolujezdce v rozsahu nabízeném u rezervace a podle dostupnosti velikostí.
4.4 V ceně Předplatného nejsou: pohonné hmoty; náhrada škod, spoluúčast a smluvní pokuty podle Nájemních podmínek; pokuty a poplatky uložené orgány veřejné moci; přistavení a odvoz motocyklu na adresu, za které Zákazník hradí základní poplatek podle ceníku a zvýhodněnou cenu {{delivery_km_rate}} Kč za kilometr; další služby, které jsou u rezervace označeny jako placené; samostatné výpůjčky výbavy bez motocyklu; zboží z e‑shopu.
4.5 Otevře‑li Poskytovatel novou pobočku, vztahuje se na ni Předplatné podle jejího typu.
4.6 **Přistavení a odvoz.** Po dobu trvání smlouvy má Zákazník u všech svých výpůjček motocyklu — z předplatného i za Běžnou cenu — nárok na zvýhodněnou cenu přistavení a odvozu podle čl. 4.1 a může si přistavení a odvoz objednat i z poboček samoobslužných, ze kterých je jinak Poskytovatel nenabízí. Přistavení a odvoz se poskytují pouze na adresy na území České republiky a v časech nabízených rezervačním systémem.

### 5. Pravidla čerpání
5.1 Zákazník rezervuje běžným postupem na webu nebo v aplikaci po přihlášení ke svému Zákaznickému účtu.
5.2 **Délka výpůjčky.** Do délky se počítá každý kalendářní den od dne převzetí do dne vrácení včetně.
5.3 **Povinná pauza.** Mezi dnem vrácení jedné Výpůjčky z předplatného a dnem převzetí následující musí uplynout nejméně {{pause_days}} celých kalendářních dnů. Pauza se počítá ode dne skutečného vrácení; u výpůjčky, která dosud neskončila, ode dne plánovaného vrácení a po skutečném vrácení se přepočítá. Vrátí‑li Zákazník motocykl dříve, začíná pauza dříve; vrátí‑li jej později, posouvá se. Pauza platí pro všechny pobočky a motocykly.
5.4 V době pauzy si Zákazník může půjčit motocykl za Běžnou cenu; taková výpůjčka se do pauzy nezapočítává a pauzu neprodlužuje.
5.5 **Počet rezervací.** Zákazník může mít současně nejvýše {{max_future_bookings}} budoucí Výpůjčky z předplatného a v téže době půjčený jen jeden motocykl.
5.6 **Platnost.** Celá výpůjčka musí spadat do doby trvání smlouvy.
5.7 **Nevyužitá rezervace.** Nepřevezme‑li Zákazník motocykl, nebo zruší‑li rezervaci později než 48 hodin před jejím začátkem, počítá se povinná pauza tak, jako by se výpůjčka uskutečnila (ode dne jejího plánovaného vrácení). Jiný postih z tohoto důvodu Poskytovatel neuplatní.
5.8 **Pozdní vrácení.** Vedle následků podle Nájemních podmínek se o dobu prodlení posouvá povinná pauza. Dostane‑li se tím do rozporu s další rezervací Zákazníka, Poskytovatel jej o tom vyrozumí a nabídne mu bezplatný přesun rezervace, její bezplatné zrušení, nebo její ponechání za Běžnou cenu. Nezvolí‑li Zákazník žádnou možnost nejpozději 24 hodin před začátkem dotčené rezervace, rezervace se bezplatně ruší.
5.9 **Úpravy rezervací.** Výpůjčku z předplatného lze měnit za podmínek Nájemních podmínek, pokud i po změně splňuje pravidla Tarifu. Část, která pravidla Tarifu přesahuje, lze sjednat jen za Běžnou cenu.
5.10 Nesplňuje‑li požadovaná rezervace pravidla Tarifu, rezervační systém Zákazníkovi sdělí důvod a nabídne mu výpůjčku za Běžnou cenu. Nájem za Běžnou cenu vzniká jen tehdy, pokud jej Zákazník výslovně potvrdí.
5.11 Zákazník nesmí pravidla čerpání obcházet, zejména zakládáním více Zákaznických účtů nebo čerpáním ve prospěch jiné osoby.

### 6. Cena a platební podmínky
6.1 Cena Předplatného za Období činí {{price_period}} Kč. Poskytovatel není plátcem DPH.
6.2 Zákazník zvolil úhradu: **{{billing_label}}**.
 a) *Jednorázově* — cena za Období po slevě {{annual_discount_pct}} % je splatná při uzavření smlouvy, a to platební kartou, bankovním převodem nebo kryptoměnou.
 b) *Ve splátkách* — cena za Období je rozložena do 12 měsíčních splátek po {{price_monthly}} Kč, hrazených výhradně platební kartou. První splátka je splatná při uzavření smlouvy, každá další téhož dne každého následujícího měsíce; nemá‑li měsíc takový den, posledního dne měsíce.
6.3 **Souhlas s opakovanými platbami.** Platí‑li Zákazník platební kartou, souhlasí s tím, aby Poskytovatel prostřednictvím poskytovatele platebních služeb strhával z karty uložené Zákazníkem splátky ceny a při obnovení smlouvy podle čl. 8 cenu, případně splátky ceny, dalšího Období. Kartu může Zákazník kdykoli změnit ve svém Zákaznickém účtu. Údaje o kartě Poskytovatel neuchovává.
6.4 **Cena se sjednává za Období jako celek.** Zákazník bere na vědomí, že provoz poboček je sezónní a že mimo motocyklovou sezónu (zpravidla od listopadu do března) mohou být pobočky uzavřeny nebo v omezeném provozu. Cena je stanovena s ohledem na to; splátky jsou rozložením ceny za celé Období, nikoli úhradou za jednotlivé měsíce, a z důvodu sezónní uzavírky ani menšího rozsahu čerpání se nesnižují.
6.5 Doklady o zaplacení vystavuje Poskytovatel elektronicky a zasílá je na e‑mail Zákazníka; Zákazník s tím souhlasí.
6.6 Po dobu běžícího Období se cena nemění.
6.7 **Kryptoměna.** Kryptoměnou lze uhradit jen jednorázovou úhradu. Cena je určena v korunách českých; množství kryptoměny se stanoví kurzem sděleným Zákazníkovi při platbě. Vrací‑li Poskytovatel platbu přijatou v kryptoměně, vrací ji v téže kryptoměně v množství odpovídajícím vracené části ceny přepočtené kurzem původní platby.

### 7. Prodlení Zákazníka
7.1 Nepodaří‑li se splátku z karty strhnout, Poskytovatel Zákazníka bez zbytečného odkladu vyrozumí a pokus opakuje. Zákazník je povinen splátku uhradit, případně kartu aktualizovat.
7.2 Po dobu prvních 30 dnů prodlení může Zákazník Předplatné nadále čerpat.
7.3 Trvá‑li prodlení déle než 30 dnů a byl‑li Zákazník nejméně třikrát upomenut, může Poskytovatel čerpání Předplatného pozastavit. Po dobu pozastavení nelze vytvářet nové Výpůjčky z předplatného a dosud nezahájené se ruší vždy 24 hodin před svým začátkem, není‑li do té doby dluh uhrazen. Pozastavení neprodlužuje Období a nezbavuje Zákazníka povinnosti hradit další splátky.
7.4 Uhradí‑li Zákazník všechny splatné splátky, čerpání se obnoví.
7.5 Neuhradí‑li Zákazník splatné splátky ani do 30 dnů od pozastavení, ztrácí výhodu splátek a Poskytovatel je oprávněn požadovat zaplacení všech zbývajících splátek ceny za běžící Období najednou, a to do 15 dnů od doručení výzvy. Po úplném zaplacení se čerpání obnoví do konce Období.
7.6 Po dobu prodlení náleží Poskytovateli úrok z prodlení v zákonné výši.
7.7 Při jednorázové úhradě nabývá smlouva účinnosti až zaplacením; není‑li cena zaplacena do 7 dnů od objednávky, objednávka zaniká.

### 8. Doba trvání a obnovení
8.1 Smlouva se uzavírá na dobu určitou v délce jednoho Období a nabývá účinnosti Dnem aktivace.
8.2 **Automatické obnovení.** Neoznámí‑li Zákazník nejpozději poslední den Období, že o pokračování nemá zájem, prodlužuje se smlouva za podmínky podle čl. 8.4 o další Období, a to i opakovaně. Obnovení může Zákazník kdykoli vypnout ve svém Zákaznickém účtu („Spravovat předplatné“) nebo e‑mailem na info@motogo24.cz; vypnutí nemá vliv na běžící Období.
8.3 Poskytovatel Zákazníka upozorní e‑mailem nejméně 30 dnů a znovu 7 dnů před koncem Období na blížící se obnovení, na možnost je odmítnout a na cenu pro další Období. Cenou dalšího Období je cena Tarifu podle ceníku platného v den odeslání prvního upozornění. Neodešle‑li Poskytovatel první upozornění včas, smlouva se neprodlužuje.
8.4 Obnovení nastává zaplacením první platby dalšího Období. Při platbě kartou strhne Poskytovatel první den nového Období z uložené karty cenu dalšího Období, při úhradě ve splátkách jeho první splátku; částku a den stržení Zákazníkovi předem sdělí v upozorněních podle čl. 8.3. Nepodaří‑li se platbu strhnout ani do 3 dnů, smlouva se neobnovuje a končí uplynutím dosavadního Období; Zákazníkovi z toho nevzniká žádný dluh. Při jednorázové úhradě bankovním převodem nebo kryptoměnou se smlouva obnovuje zaplacením ceny dalšího Období na základě výzvy Poskytovatele; není‑li cena zaplacena do konce Období, smlouva uplynutím Období končí bez dluhu. Po obnovení při úhradě ve splátkách pokračují měsíční splátky a platí pro ně čl. 7.
8.5 Pro další Období může Zákazník zvolit jiný Tarif, včetně nižšího, i jiný způsob úhrady.

*(pokračování — čl. 9–16, přílohy, proměnné a poznámky pro advokáta: `P5b_smlouva_cast2.md`)*
