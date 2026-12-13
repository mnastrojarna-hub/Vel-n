# P4 — Předplatné: otázky na majitele, připomínky, rizika

Dokud nejsou zodpovězené otázky označené ★, část P se NEPROVÁDÍ (krypto část K na nich nezávisí).

## 1. Otázky (u každé je návrh — stačí odpovědět „ano“ nebo opravit)
| # | Otázka | Návrh |
|---|---|---|
| ★1 | **Zimní uzavírka.** Zákazník platí 12 měsíců, ale mimo sezónu (zadání počítá duben–říjen, 214 dní) se nejezdí / pobočky zavírají. Platí se i v zimě? | Ano, 12 splátek bez ohledu na sezónu (cena je tak spočítaná), ale říct to na stránce NAPLNO; zvážit „koupě od října do února = platnost začíná 1. 3.“ |
| ★2 | **Po 12 měsících** — končí, nebo se samo obnovuje? | V1: končí; 30 a 7 dní předem nabídka nového. Automatické obnovení až později (právně citlivější). |
| ★3 | **Rezervace zdarma, které zákazník nevyužije.** Bez postihu jde držet 3 termíny na nejlepší víkendy, nepřijet a blokovat motorky platícím zákazníkům. | Nevyzvednutá rezervace = pauza běží, jako by jel (od plánovaného konce); zrušení méně než 48 h předem totéž; 3. nevyzvednutí → upozornění obsluze. |
| ★4 | **Název.** „MotoGo24 klub“ už v appce znamená věrnostní program („Můj klub“). | Předplatné pojmenovat jinak — „MotoGo24 Předplatné“ / „MotoGo24 Pass“ / „Jezdi bez limitu“; tlačítko na Domů „Přidej se — jezdi za jednu měsíční cenu“. |
| ★5 | **Výklad pauzy.** Celé dny (START: jízda 1.–2. 5. → další nejdřív 12. 5.), nebo přesně na hodiny od vrácení? | Celé dny (systém je denní; jednodušší hlášky). |
| ★6 | **Neuhrazená splátka a už vytvořené budoucí rezervace.** | Pozastaveno = nové čerpání nejde; existující rezervace se začátkem do 3 dnů čekají na úhradu, bez úhrady do 24 h před začátkem se ruší (s oznámením). |
| ★7 | **Zákazník přestane platit úplně** (závazek 12 měsíců). | Po vyčerpání pokusů Stripe: předplatné zůstane pozastavené, dluh eviduje Velín, vymáhání ručně; text ve smlouvě. |
| 8 | **Příplatky** (přistavení, doplňková výbava, pojištění navíc) | Platí se běžně; jen cena pronájmu motorky je 0 Kč. |
| 9 | **Věrnostní body a úroveň** za výpůjčky z předplatného | Nepočítat (jinak předplatitel vyletí na nejvyšší úroveň a slevu). |
| 10 | **Ověření karty u nulové rezervace** (web ho dnes vyžaduje) | U předplatného ne — zákazník je ověřený koupí. |
| 11 | **Roční platba převodem (QR)?** Zadání říká jen karta; krypto jste doplnil. | Povolit i převod (stejná cesta jako poukaz), pokud nevadí. |
| 12 | **Kdo si smí koupit** — musí mít před koupí nahrané doklady a řidičský průkaz? Skupina ŘP nemusí stačit na všechny motorky. | Koupit může každý přihlášený 18+; doklady se řeší u první rezervace jako dnes; na stránce upozornění „rezervovat lze motorky odpovídající vašemu řidičskému oprávnění“. |
| 13 | **Úpravy rezervace z předplatného** (prodloužení, zkrácení, výměna motorky) | V1: bezplatný přesun termínu a zrušení; ostatní „zrušit a vytvořit novou“. Plné úpravy v další etapě. |
| 14 | **Změna tarifu v průběhu** (START → PREMIUM) | V1 jen ručně přes obsluhu (Velín); samoobslužně později. |
| 15 | **Odstoupení od smlouvy do 14 dnů** (koupě na dálku) a vrácení peněz, když už jezdil | Text připraví / schválí právník; technicky: obsluha ve Velínu ukončí a vrátí poměrnou část. |
| 16 | **Více předplatných / dárek** | Jedno na účet, nepřenosné (dle zadání); darování v V1 ne. |
| 17 | **Výpůjčky jen výbavy a e‑shop** | Mimo předplatné. |
| 18 | **Nové pobočky** | Řídí se typem pobočky automaticky (samoobslužná = všechny tarify). |
| 19 | **Kalkulačka úspory** na stránce | Ano, jednoduchá (počet dní ročně → srovnání) — pokud čísla vychází příznivě; jinak vynechat. |
| 20 | **Krypto roční platba a vratka** | Stejně jako část K: vrací se v téže minci, ručně. |

## 2. Připomínky k zadání
1. **START a STANDARD = dnes jen Velké Němčice** (jediná samoobslužná pobočka). Na stránce to musí být vidět dřív, než zákazník zaplatí — jinak reklamace.
2. **Dostupnost.** „Neomezený počet výpůjček“ + málo motorek na jedné pobočce = předplatitelé si navzájem (a platícím zákazníkům) obsadí víkendy. Doporučuji od začátku strop počtu prodaných předplatných na tarif (nastavitelný ve Velínu; „vyprodáno — zapište se“), případně pravidlo „nejvýš 1 víkendová rezervace dopředu“.
3. **Pauza 9 dní u dvoudenní jízdy** vychází na cyklus 11 dní → víkend co druhý týden nevyjde přesně (So–Ne, další nejdřív středa za 10 dní → tedy až třetí víkend, pokud chce sobotu). Zákazníci to budou počítat; možná lépe pauza 5 nebo 12 dní, ať vychází na týdny. Jen k úvaze — čísla jsou nastavitelná.
4. **Pozdní vrácení** posune pauzu a může rozbít další rezervaci — systém nabídne řešení (přesun / zrušení / běžná cena); pravidlo musí být ve smlouvě.
5. **Poškození, spoluúčast, pokuty, pozdní vrácení** — platí běžné podmínky pronájmu; ve smlouvě o předplatném to výslovně zopakovat.
6. **Měsíční platba = opakované strhávání z karty** je pro systém nová věc (dnes jen jednorázové platby). Použije se hotové řešení Stripe (ne vlastní strhávání) — nejmenší riziko. Majitel musí ve Stripe zapnout zákaznický portál a přidat události k webhooku.
7. **Krypto nejde strhávat opakovaně** → proto jen roční platba (jak jste napsal).
8. **Slevové akce** (Slevomat, kódy) se s předplatným nesčítají — říct na stránce.
9. **Účetně:** roční platba předem = příjem za službu poskytovanou 12 měsíců (časové rozlišení) — probrat s účetní. Bez DPH (firma není plátce); kdyby se jím stala, změní se texty a doklady.
10. **Ekonomické předpoklady ze zadání (§6)** uložíme jako nastavení; skutečné využití (dny, km, „vytěsněné“ placené rezervace) půjde ve Velínu porovnat s předpokladem až po první sezóně — návrh přehledu jako další etapa.

## 3. Rizika provedení a jak je plán ošetřuje
| Riziko | Ošetření |
|---|---|
| Klient si podvrhne nulovou cenu / vazbu na předplatné (appka vkládá rezervace přímo) | vazbu nastavuje jen serverová funkce; hlídací trigger; `process-payment` věří jen serverové vazbě |
| Souběh — dvě rezervace naráz obejdou limit 3 / pauzu | zámek na zákazníka v `apply_subscription_to_booking` |
| Stripe pošle událost dvakrát / v jiném pořadí | zápis splátek podle čísla dokladu Stripe, opakování nic nezmění |
| Záměna předplatného s běžnou platbou ve `webhook-receiver` | rozlišení podle druhu relace a metadat, testy se vzorovými událostmi |
| Rozbití stávajících rezervací a slev | nové sloupce jsou volitelné; bez předplatného se žádná nová větev nespustí; přepínače vypnuté |
| Triggery nad objednávkami e‑shopu (poukazy se poznávají podle názvu položky) | předplatné má vlastní vazbu `subscription_id`; test, že se nevystaví poukaz |
| Doklady za nulové rezervace | pravidlo „nulová rezervace z předplatného = žádná faktura“, test |
| Pauza po dřívějším / pozdním vrácení | přepočet triggerem při dokončení; sada testů scénářů |
| Zamítnutí appky v obchodě | samostatný přepínač pro iPhone; platba mimo nákupy v aplikaci jako u rezervací (ověřit aktuální pravidla Apple / Google před vydáním) |
| Právní texty | smlouva a podmínky předplatného od právníka PŘED zapnutím; bez nich přepínače zůstávají vypnuté |

## 4. Co je potřeba od majitele před provedením části P
1. Odpovědi na ★1–★7 (ostatní platí návrh, pokud neřeknete jinak).
2. Text smlouvy a podmínek předplatného (nebo pověření právníka); krátké prodejní texty schválíte z návrhu.
3. Ve Stripe: zapnout zákaznický portál, přidat události k webhooku (přesný seznam dostanete v kroku P‑2).
4. Fotky / grafika pro stránku (nebo souhlas s použitím stávajících fotek motorek).
5. Rozhodnutí o stropu počtu předplatných na tarif.
