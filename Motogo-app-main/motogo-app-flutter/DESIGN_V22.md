# MotoGo24 appka · nový vzhled v2 — pravidla majitele (DESIGN_V22)

Krátká verze návrhového dokumentu nového vzhledu (v2). Platí pro OBA stromy appky (`motogo-app-flutter` = Android, `motogo-app-flutter-ios` = iOS) a jen pro nový vzhled za kill-switchem `feature_flags.app_v2_ui`; starý vzhled zůstává beze změny. Obecné pravidlo „v2 = jen upgrade vzhledu“ a synchronizace stromů: kořenový `CLAUDE.md`, bod 6 sekce o dvou stromech appky.

## 0.1 Zpětná vazba majitele 2026-10-16 (R1–R6, doslovně z původního dokumentu)

Tabulka je převzatá beze změny (odkazy „§1“ … „§9“ míří do původního dlouhého dokumentu, viz níže).

### 0.1 Owner feedback 2026-10-16 → where it is answered

| Owner (verbatim gist) | Answer |
|---|---|
| R1 "aby ten člověk měl pocit, že roste … zelené, modré uprostřed, kovy … aby se žádné barvy ranků nepodobaly … 13. stejný jako 20." | §1: one growing 20-level ramp (greens → metals → deepening blues → VIP crimson / gold / pearl → fiery Legenda), ΔE00 ≥ 12.38 for every pair, ≥ 15.60 for neighbours, no pink or purple, prestige of effects rising strictly (flat → metallic → glow → animated foil → fire). Guarded SQL as text. |
| R2 "děkovacích stránek je strašně moc druhů … vždycky musí appka ukázat smysluplnou hlášku, co se pokazilo, proč to nejde, jak to opravit … nikde se to nesmí zaseknout" | §5: new **Stavy** board, ≈ 290 rows in 19 groups (≈ 270 drawn variants, the rest point to a shared one), one template (what · why · how to fix · working action · never hangs), 5 tones, tykání, 8-language rules, hang guards per await (§5.6). |
| "Opravujeme jenom vzhled, ale funkčnost je brutálně odladěná" | The look cannot fix a false message: §5.5–5.6 and §8 list the code requirements that each state needs (error-code mapping, timeouts, idempotent retries, the 15 Kč minimum, honest SOS location). |
| R3 "Nikde jsem tam nenašel zaznamenat moji jízdu, tlačítko." | §4: **ZAZNAMENAT JÍZDU** = primary action of the Trasy tab (record dock on all 3 segments) + first row of Home "Moje zážitky" + full-screen recorder with 18 states. |
| R4 "svítí zeleně jenom první a poslední den, ale měly by být zvýrazněny všechny dny … v jednotné barvě" | §3: one continuous solid `#74FB71` band for start, every day between and end, in every calendar of the app. |
| R5 "aby to nebylo příliš zelený a černý … až moc tmavý, anebo jednolitý … místama bílý pozadí … chybí tam trošku kontrast" | §2: white / canvas pages, one dark hero per phone window, light forms and lists, dark only for photos, live states and the money moment; meta text and input borders raised to AA. |
| R6 "aby tam vždycky bylo dobře viditelné tlačítko zpět a z každé obrazovky se dalo jít zpět" | §6: one back/close standard (44 px, three surface styles, fixed positions, per screen type, system back rules) + per-board audit. |
| "verze 2 nebo 3 asi OK, ale furt je tam ještě hodně co zlepšovat" | §7: concrete detail fixes per board. |
| Earlier points (V2 1–14, V21 2026-10-15) | Unchanged. Level-up celebration stays exactly as shipped ("pozor lvl up video neměň"). |

## Co obsahoval původní dokument (zkráceno)

Původní `DESIGN_V22.md` (iterace 2.2, rozšíření `DESIGN_V21.md` → `DESIGN_V2.md` → `appdesign_spec.md`; ~150 kB, z repa odešel při úklidu) popisoval návrhové tabule a port do Flutteru: rampu 20 barev hodností (R1, SQL `20261016_loyalty_colors_ramp` dosud nenasazené), systém ploch „bílé sekce, tmavé hero“ a barevné tokeny (R5), jednotný zelený pás termínu v kalendářích (R4), tlačítko „Zaznamenat jízdu“ a nahrávání jízdy (R3), tabuli Stavy se ~290 stavy výsledků, poděkování a chyb s pravidlem „co · proč · jak opravit · funkční akce · nikdy se nezasekne“ (R2), standard tlačítka zpět/zavřít 44 px (R6), opravy detailů po tabulích, poznámky k portu, otevřené otázky majitele (§9) a kontrolní seznam. Oslava level-upu zůstává beze změny. Podrobnosti jsou v historii gitu (soubor existoval do úklidu repa).

## Nový ceník výbavy a doplňky — rozhodnutí majitele 2027-01-02

Změna pro první sestavení appky po 2. 1. 2027 (Android i iOS). Výslovná výjimka z pravidla „v2 = jen upgrade vzhledu“ (zadání majitele: dokumenty „ceník samotné výbavy“ a „doplňková výbava“); platí v obou vzhledech.

- **Samotná výbava:** cena = první den + nižší příplatek za další dny („250 Kč první den, každý další +100 Kč“), v souhrnu cena za celou výpůjčku a nabídka „přidej bez příplatku“, když strop kompletu chybějící kus pokryje. Objednávky založené dřív ukazují původní cenu za den.
- **Doplňky** (nepromoky, páteřák, tankvaky, síť, zámek): v objednávce výbavy za kus, v rezervaci motorky zdarma (bez zámku) — jen když je server vrátí jako volné (`get_gear_extras`).
- **Úprava rezervace motorky** (majitel: „musí se to nechat dělat všude“, „hlavně zachovej design“): pod kartou „Doplňky“ stejná karta „Doplňky zdarma k motorce“ (`reservation_edit_moto_extras.dart`); ukládá se sama po klepnutí, protože je zdarma. Karty vypadají jako sousední řádky (zelený rámeček vybraného, `GearExtrasV2.moto`).
- Výbava spolujezdce a boty k motorce mají u ceny „za celou výpůjčku“.
- Bez nového SQL (chybějící sloupce / RPC) se appka chová jako dřív.

## 5.0.10 — rozhodnutí majitele 2026-12-27

Změna pro verzi appky 5.0.10+128 (Android i iOS). Výslovná výjimka z pravidla „v2 = jen upgrade vzhledu“ — na obrazovce po zaplacení přibyl jeden nepovinný dotaz.

- **„Odkud o nás víš?“** (majitel: „jakmile přijde nový člověk, tak bude zaškrtávat, odkud o nás ví … u historických zákazníků … se ptát nebudeme“): karta na obrazovce po zaplacení rezervace motorky v obou vzhledech (`features/payment/heard_from_card.dart`; nový vzhled pod „Co bude dál“, starý nad řádkem o e-mailu). Ukáže se JEN novému zákazníkovi po zaplacení první rezervace — rozhoduje server (RPC `heard_from_ask`: žádná starší zaplacená rezervace, žádná dřívější odpověď), který vrací i nabízené odpovědi a jejich pořadí. Jedno klepnutí = odpověď (RPC `heard_from_answer`); „Jinde“ nabídne krátký nepovinný text; po odpovědi poděkování a možnost změnit. Nic neblokuje — kdo neodpoví, pokračuje jako dřív.
- Bez SQL `20261231a`, při chybě nebo když server řekne „neptat se“, karta nezabírá žádné místo a obrazovka je stejná jako v 5.0.9.
- **Na všech děkovacích obrazovkách rezervace** (majitel: „aby to bylo na všech možných děkovacích stránkách“): po platbě kartou, převodem i kryptoměnou (všechny končí na téže obrazovce, s doklady i bez) a na potvrzení výpůjčky jen výbavy (`gear_rental/gear_done_screen.dart`, oba vzhledy). Když server platbu ještě nevidí, karta se zeptá znovu (po 3, 8 a 20 s). Objednávka e-shopu ani poukaz otázku nemají. Skutečnou obrazovku s kartou hlídá `test/heard_confirmation_screen_test.dart`.
- Stejná otázka je na webu na stránce potvrzení; odpovědi čte majitel ve Velínu → Marketing → Měření → „Odkud o nás zákazníci vědí“.

## 5.0.9 — rozhodnutí majitele 2026-12-26

Změna pro verzi appky 5.0.9+127 (Android i iOS; majitel: „určitě udělej rezervace v apce“, „verzi aplikací 5.0.9, kde to bude“). Na vzhledu, obsahu ani postupu se **nic nemění** — nepřibyla žádná obrazovka, tlačítko ani dotaz.

- **Z jaké kampaně přišla rezervace z appky (jen Android):** appka si jednou přečte, z jaké kampaně byla nainstalována (Google Play Install Referrer), a připojí to k rezervaci vytvořené v appce (`core/install_source.dart` → RPC `mkt_attach_app_source`). Čte se **jen se souhlasem uživatele s marketingem** (Profil → souhlasy, `profiles.marketing_consent`); bez souhlasu se Google Play vůbec neptá. Instalace bez kampaně se neposílá. Údaj slouží jen přehledu „Odkud přišly rezervace“ ve Velínu, reklamním systémům se neposílá.
- **iPhone** takový údaj od Applu nedostává — kód je v obou stromech stejný a na iOS tiše skončí.
- Bez SQL `20261229a` appka nic neposílá (chování 5.0.8).

## 5.0.6 — rozhodnutí majitele 2026-12-17

Změna pro verzi appky 5.0.6+124 (Android i iOS). Je to **výslovná výjimka** z pravidla „v2 = jen upgrade vzhledu“ (majitel: „v aplikaci musí jít všechno úplně stejně jako na webu“); platí v obou vzhledech.

- **Platba převodem / QR (oba vzhledy):** v platbě rezervace motorky, výpůjčky výbavy, doplatku úpravy, „přidat kus“, v pokladně e-shopu (zboží i dárkový poukaz) a u ročního předplatného přibyl pod kartou řádek „Zaplatit převodem (QR)“ → obrazovka platby (QR, číslo účtu, IBAN, VS, částka a zpráva s kopírováním, odpočet lhůty ze serveru, stav čeká / zaplaceno / vypršelo / zrušeno, „Zaplatit jinak“, „Zrušit platbu převodem“, u rezervace odkaz na zrušení rezervace, po vypršení požadavku „Vystavit nové platební údaje“). Lhůta (výchozí 3 hodiny) a všechny platební údaje jdou ze serveru (`get_payment_capabilities`, `qr-payment`, `booking_pay_window`); rezervaci drženou serverem appka sama neruší. Měsíční předplatné jen kartou.
- **Fakturace na firmu (oba vzhledy):** na platební obrazovce rezervace, v pokladně e-shopu a u koupě předplatného volba „Fakturovat na firmu“ (název, IČO, DIČ, adresa); údaje se uloží k účtu (`set_my_billing_company`) a jdou jen na doklady, smlouva zůstává na jméno. V Moje předplatné karta s fakturačními údaji.
- **Kódy (oba vzhledy):** dárkový poukaz jde zadat i u výpůjčky výbavy a v e-shopu, slevový kód i u výbavy — podle toho, co server ohlásí (`codes.<druh>`); nákup poukazu dárkovým poukazem nejde, předplatné nebere Slevomat.
- **Odkaz z e-mailu „Dokončit rezervaci“** (`https://www.motogo24.cz/app/reservations?pay=<id>`) otevře platbu nezaplacené rezervace stejně jako panel „Dokončit platbu“.
- Vše se ukáže jen, když to server nabízí (přepínače `bank_payments_app(_ios)`, `checkout_parity_app(_ios)`); bez nich je appka jako 5.0.5.
- **Doplnění majitele 2026-12-18, vydává se jako 5.0.7+125 (oba vzhledy) — „chci zůstat vždycky v aplikaci“ (ve správě předplatného zrušeno i tlačítko „Otevřít na webu“; odkaz na web zůstává jen jako nouzový krok u chybových hlášek):** (1) Profil → Můj účet má pod osobními údaji volbu „Fakturovat na firmu“ se samostatným uložením (`profile/profile_company_card.dart`, stejné RPC jako u platby — údaje jsou pak u platby předvyplněné); (2) u koupě předplatného se z appky NEODCHÁZÍ na web: tlačítko „Zaplatit převodem na webu“ je pryč (převod = řádek v appce, jen když ho server hlásí) a „Plné znění smlouvy“ otevře vzor smlouvy v prohlížeči dokumentů appky (`documents/legal_sample.dart`, šablona `subscription_contract`); (3) Dokumenty a smlouvy → Obchodní podmínky a vzory mají navíc „Smlouva o nájmu výbavy“ a „Smlouva o předplatném“ (vzory, šablony `gear_rental_contract` / `subscription_contract`); (4) karta „Smluvní strana“ vypisuje údaje pod sebou (popisek, pod ním hodnota vlevo — `SubField`). (5) obrazovka platby převodem má „Sdílet QR kód“ — obrázek QR + platební údaje textem systémovým sdílením (`payment/bank/bank_qr_share.dart`); kvůli tomu majitel 2026-12-18 schválil novou knihovnu `share_plus` (Android `^13`, iOS `^10` kvůli pinu `package_info_plus ^8`; kód používá `Share.shareXFiles`, které mají obě řady). Kopírování účtu, IBAN, VS i částky zůstává.

## 5.0.5 — rozhodnutí majitele 2026-12-13

Změna vydaná ve verzi appky 5.0.5+123 (Android i iOS). Je to **výslovná výjimka** z pravidla „v2 = jen upgrade vzhledu“; platí v obou vzhledech.

- **Platba kryptoměnou — výjimka (majitel 2026-12-13, oba vzhledy):** na platební obrazovce (rezervace, doplatek úpravy rezervace) a v pokladně e-shopu přibyl pod platbou kartou řádek „Zaplatit kryptoměnou“ → výběr mince (síť zvýrazněná u tokenů) → obrazovka platby (přesná částka a adresa s kopírováním, QR, „Otevřít v peněžence“, odpočet platnosti kurzu, stav čeká / dorazila / zaplaceno / vypršelo, „Zaplatit kartou“ jako únik). Rezervaci s otevřeným krypto požadavkem drží server po dobu platnosti kurzu (3 h) — plovoucí tlačítko nezaplacené rezervace odpočítává do `expires_at` a otevře krypto platbu. U rezervace placené kryptem je v Platbách poznámka k vratce s odkazem na web („Zadat adresu pro vratku“). Volba se ukáže jen, když ji server nabízí (`get_crypto_payment_options`); jinak je appka jako dřív. Appka krypto nedrží ani neposílá — jen zobrazuje údaje ze serveru (`features/payment/crypto/**`).
- **Předplatné MotoGo24 — výjimka (zadání P-5, oba vzhledy):** řádek s korunkou „Jezdi za jednu měsíční cenu“ / „Předplatné {tarif}“ na Domů (pod „Půjčit samotnou výbavu“), nahoře v E-shopu a v Profilu → nabídka (měsíčně / ročně, karty tarifů, jak to funguje, pauza, časté dotazy) → objednávka (informace před smlouvou, souhlasy, platba kartou na stránce Stripe, roční i kryptem, převod přes web) a „Spravovat předplatné“ (stav, platby, automatické obnovení, tarif na další období, přechod na vyšší, aktualizace karty, odstoupení). V rezervačním formuláři karta „Zaplaceno předplatným — 0 Kč“ s volbou „Raději zaplatit běžnou cenu“ (promo kód skrytý, výbava v ceně, sleva dopravy předplatitele); v úpravě rezervace přepočet dnů navíc / vratky ze serveru a doplatek stávající platební cestou. Každé zamítnutí říká proč, jak dál, tlačítko dalšího kroku a „Zpět“ (P10). Vše se ukáže jen, když to server nabízí (`get_subscription_offer`, `get_my_subscription`); jinak je appka jako dřív (`features/subscription/**`, `features/payment/sub_change.dart`, `features/reservations/reservation_edit_sub.dart`).
- **Předplatné — doplnění (rozhodnutí majitele 2026-12-14, zadání P13, oba vzhledy):** ve „Spravovat předplatné“ přibylo „Přejít na měsíční platbu“ (roční předplatné, od dalšího období; vysvětlení + souhlas → zadání karty na stránce Stripe; jen když to server nabízí — `can_switch_monthly`), jednorázové platby (dlužná splátka, zbývající cena, další rok, vyšší tarif) kartou i kryptoměnou a převodem přes web — i když předplatné běží na kartě, karta „Storno zdarma“ (výhoda předplatitele; i v nabídce tarifů), stav „čeká na zaplacení“ s tlačítkem „Dokončit platbu“ (nedokončená stránka Stripe, zavřená appka, rozpracované krypto), hláška o obnoveném předplatném po pozdní platbě a u skončeného, co se stane s pozdní platbou. V objednávce se appka (jako web) zeptá na datum narození, když v profilu chybí. Náhled storna a zkrácení bere procento ze serveru (`get_booking_cancel_terms`; předplatitel ruší nepřevzatou motorku se 100% vratkou). Termín přes limit tarifu ve formuláři: krok „Doplatit N dní navíc“ potvrdí výpůjčku na délku limitu a na děkovací stránce hned nabídne doplatek zbylých dní (úprava rezervace, karta i kryptoměna). Úprava termínu a místa najednou se uloží v jednom kroku, když změna termínu nic nestojí; s doplatkem zůstávají dva kroky (server je najednou nepřijímá). Smazání účtu s běžícím předplatným vysvětlí proč a vede do správy předplatného.

- **Předplatné a e-shop — vzhled a obsah (rozhodnutí majitele 2026-12-17, výslovná výjimka, oba stromy):** hlavní tlačítka předplatného a e-shopu („Vybrat {tarif}“, „Koupit poukaz“, košík, pokladna) svítí vždy MotoGo zelenou, ne barvou hodnosti zákazníka (na 1. hodnosti působila matně); stránka „MotoGo24 Předplatné“ má tmavé hero, karty tarifů s doporučeným tarifem a roční úsporou, „Tarify vedle sebe“, bloky „Co předplatné umí“ / „Na co si dát pozor“ a časté dotazy — všechna čísla a podmínky jdou z nabídky serveru (`get_subscription_offer`), věta bez hodnoty se vynechá, nic natvrdo; v E-shopu je nahoře dlaždice předplatného nad dárkovým poukazem (stránka poukazu se nemění, jen zelené tlačítko); nezaplacená objednávka předplatného má nahoře kartu s „Dokončit platbu“ a „Zrušit objednávku“ (jen když server pošle `can_cancel_pending`; volá edge `subscription-checkout` `cancel_pending`); při koupi jde zadat slevový kód nebo dárkový poukaz (jen když nabídka hlásí `discount_codes: true`; cena, rozpis splátek a „Zaplatíš teď“ výhradně ze `subscription_quote`); v kroku koupě se vyplňují údaje smluvní strany (totožnost jako u nájemní smlouvy) a AI agent dostává `platform` / `app_version` / `supports_gear`. Starý vzhled má stejný obsah a stejné kroky.

## 5.0.4 — rozhodnutí majitele 2026-12-03

Změny vydané ve verzi appky 5.0.4+122 (Android i iOS). Jsou to **výslovné výjimky** z pravidla „v2 = jen upgrade vzhledu“; platí v obou vzhledech.

- **Červené tečky u „Faktury a vyúčtování“, „Dokumenty a smlouvy“ a u Rezervací — výjimka (majitel 2026-12-03, oba vzhledy):** appka je hlavní kanál, e-mail jen pojistka. Nová faktura / nový dokument rozsvítí odznak s počtem u svého řádku v Profilu a přičte se k odznaku záložky Profil (starý vzhled: Domů + tlačítko menu); nová rezervace (motorka i výbava, z webu i z appky) rozsvítí tečku na záložce Rezervace. Otevřením seznamu tečka zhasne; viděné položky drží telefon na účet, první spuštění nic nerozsvítí (`core/fresh_marks.dart`).
- **„Přidat kus“ v úpravě výpůjčky jen výbavy — výjimka (majitel 2026-12-03, oba vzhledy):** pod „Odebrat kus“ jde přidat druh výbavy, který ve výpůjčce ještě není (jeden kus na druh; do vyzvednutí). Cena předem; nezaplacená výpůjčka nebo doplatek 0 Kč = zapíše se hned, zaplacená = až po doplatku kartou stávající platební cestou (kus zapisuje výhradně server). Sekce se ukáže, jen když ji server nabízí (`get_gear_add_options`); jinak je obrazovka jako dřív (`features/reservations/gear/gear_add_*.dart`, `v2/res_gear_add_v2.dart`).

## 5.0.3 — rozhodnutí majitele 2026-11-27

Majitel při zkoušení 5.0.2 výslovně požádal o tyto změny nového vzhledu (verze appky 5.0.3+121, Android i iOS). Jsou to **výslovné výjimky** z pravidla „v2 = jen upgrade vzhledu“; logika, ceny, košík, platby, cesty a starý vzhled se nemění.

- **Karta ranku pryč z Trasy → Moje — výjimka** („v trasách je navíc můj rank … rank přece vidím v profilu a když kliknu na odznak“): souhrn „Moje zážitky“ končí počty (jízdy, uložené trasy, objevená místa) a tlačítkem „Vytvořit novou trasu“; rank zůstává v Profilu a pod odznakem v hlavičce.
- **E-shop se prohlíží jako motorky — výjimka:** seznam = jeden produkt na obrazovku se stejným přichytáváním jako Motorky (celá fotka, víc fotek = listování do stran, název, první řádky popisu, velikosti, cena, „Skladem“ / „Vyprodáno“, pořadí „n / celkem“, tlačítko „Detail“, šipka nahoru); nahoře na kartě zůstává zpět a košík s počtem. Dárkový poukaz, košík, pokladna, prázdný a chybový stav i načítání fungují jako dřív.
- **Detail produktu jako detail motorky — výjimka:** velká fotka nahoře (listování, zpět, „Skladem“ / „Vyprodáno“, počítadlo fotek) a pod ní bílý list s názvem, cenou, barvou a materiálem, popisem, velikostmi, množstvím a „Přidat do košíku“ — chování beze změny.
- **Tlačítko „Nová rezervace“ v Rezervacích, vždy — výjimka** (i s aktivní nebo nadcházející rezervací, i v prázdném, chybovém a načítacím stavu): hned pod hlavičkou, na krátkém telefonu nižší; nahradilo „Rezervovat motorku“ v prázdném bloku, aby tlačítko nebylo dvakrát. Vede do Motorek, kde je čip „‹ Rezervace“ a pod nadpisem výzva **„Vyber si motorku“** (do přepnutí záložky).
- **Tlačítko „Rezervovat“ na kartě motorky vedle „Detail“ — výjimka** (Motorky i seznam na Domů): „Detail“ = prohlédnout motorku, „Rezervovat“ = stejný vstup jako tlačítko v detailu (`detailReserve` → `startBookingFromSelection`). S vybraným termínem rovnou formulář rezervace s tímto termínem; bez termínu (nebo když je termín u té motorky obsazený) detail otevřený na kroku „Termín“ s kalendářem.
- **Vybraný termín v kalendáři svítí celý stejně** — první, poslední i prostřední dny mají stejnou výplň i barvu čísla, jak říká legenda „Tvůj termín“. V novém vzhledu to sdílený kalendář (`TripCalendar`, R4) už splňoval; 5.0.3 přidává test, který hlídá vykreslené barvy. Web opravuje samostatná úprava.
- **Kalkulačka „Spočítat cenu“ umí přistavení a odvoz — výjimka:** krok ④ „Předání a výbava“ nabízí vyzvednutí na pobočce / přistavení na adresu a vrácení na pobočce / odvoz z adresy **se stejnými pravidly jako rezervace** (sekce předání rezervačního formuláře i s listem adresy, GPS a mapou; přistavení jen u motorek z obslužné pobočky, u samoobslužné zamčená volba s vysvětlením; 1 000 Kč + 40 Kč/km za každou stranu, cena se přičte až s potvrzenou adresou; věrnostní sleva se na dopravu nevztahuje; hláška +6 h jen jako upozornění) a **volby přenáší do rezervace** — „Rezervovat“ otevře formulář s motorkou, termínem, místem předání, adresami i cenou dopravy a formulář si vše znovu ověří. Čas vyzvednutí, výbava a velikosti se dál volí až v rezervaci; kalkulačka před „Rezervovat“ nic z rozpracované rezervace nemění.

## 5.0.2 — rozhodnutí majitele 2026-11-15 a 2026-11-19

Majitel po vydání 5.0.1 nahlásil chyby a požádal o tyto změny (verze appky 5.0.2+120, Android i iOS). Body označené **výjimka** jsou výslovné výjimky z pravidla „v2 = jen upgrade vzhledu“.

- **Systémové Zpět na Androidu appku nikdy nezavře** (oba vzhledy): otevřený list/dialog se zavře, vnořená stránka jde o krok zpět, kořen jiné záložky vede na Domů, Domů posunuté dolů se vrátí nahoru, Domů nahoře = nic. Řeší centrálně `lib/core/mg_back_dispatcher.dart` (`MgBackButtonDispatcher`, `mgClaimBack` v `main.dart`); Domů registruje svůj scroll v `mgHomeScroll`.
- **Karta věrnostního ranku na Domů je zrušená — výjimka** („rámeček je hrozně veliký … zavádějící“). Rank zůstává v Profilu („Můj klub“). Starý vzhled beze změny.
- **Avatar Profilu je hranatý — výjimka** (zaoblený čtverec jako logo MotoGo a odznak ranku): tlačítko Profil ve spodním menu i avatar vlevo nahoře v hlavičce stránky Profil.
- **Trasy → Místa:** chybová karta se ukáže jen, když selže katalog míst a není co zobrazit. Výpadek komunitních míst sám o sobě chybu neukazuje.
- **Mapa sloučené cesty:** štítek „Odhad trasy · bez GPS“ je v mapě nejvýš jednou (u nejdelšího úseku bez GPS), ne u každého úseku.
- **„Půjčit samotnou výbavu“ na Domů — výjimka** (nový řádek mezi akcemi vedle „Spočítat přesnou cenu“ a „Zaznamenat jízdu“, v obou vzhledech). Pod ním objednávka výpůjčky výbavy **1:1 jako web `/pujceni-obleceni`** (pobočka → termín → výbava a velikosti → kontakt, poukaz, souhlasy → souhrn → platba v appce → potvrzení s nahráním dokladu). Řádek se ukáže jen při `app_settings.gear_rental.enabled` **a** `app_visible` a když appka nabízí aspoň jednu pobočku. **Od 5.0.3 (majitel 2026-11-20: „v app stejně jako web“) celý rok**, i když jsou pobočky v zimní uzavírce (`branch_closures`); zavřené dny jen nejdou vybrat v kalendáři objednávky. Ve 5.0.2 se řádek ukazoval jen při pobočce otevřené v daný den. Výpůjčky výbavy jsou v Rezervacích (karta, detail, kódy, postup, úprava velikostí a odebrání kusu přes RPC; změna termínu zatím odkazem na web). „Zdarma od ranku 15“ v tomto kole není (majitel: „zatím 1:1“). Detail: `GEAR_RENTAL_APP.md`, `GEAR_RENTAL_APP_EDIT.md`.

## 5.0.1 — rozhodnutí majitele 2026-11-14

Majitel po instalaci 5.0.0 výslovně požádal o tyto změny nového vzhledu (verze appky 5.0.1+119, Android i iOS). Jsou to **výslovné výjimky** z pravidla „v2 = jen upgrade vzhledu“; vše ostatní ze staré appky musí fungovat dál beze změny. Backend se nemění (čte se jen existující `get_motos_availability_status`, `branch_closures`, `check_moto_availability`, `get_moto_booked_dates`).

### Domů
- **Žádný předvybraný termín.** Bez zadaných dat není zaškrtnutý žádný víkend (čipy zůstávají jako zkratky; druhé klepnutí na zaškrtnutý čip termín zruší).
- **Nabídka ukazuje všechny motorky**, na které zákazník smí (otevřená pobočka, bez vozíků, pravidlo dětské motorky, skupiny ŘP), s fotkou; limit 5 motorek zrušen. S termínem jen motorky volné v termínu (kontrola po dávkách, počítadlo s točícím se kroužkem, dokud se nedopočítá).
- **Cena „Tvoje cena od X Kč/den“** (se slevou hodnosti a přeškrtnutou ceníkovou), detail motorky bez termínu ukáže stejnou „od“ cenu.
- **„Volná dnes“ / „Volná od <datum>“** z `get_motos_availability_status` (jedno volání pro celou flotilu; chyba = bez odznaku); totéž na kartě Motorky a v hero detailu. S termínem, kdy je vše obsazené, jantarový odznak „Obsazená v termínu“.
- **Tlačítko „Vybrat termín“** otevře kalendář TÉ motorky (její obsazené dny a ceny, nic předvybraného); po výběru je volná motorka v nabídce první. Když je v termínu vše obsazené nebo zavřené, karta nikdy neukáže prázdné místo: dál fotky motorek, banner „V tyhle dny máme zavřeno“ (všechny pobočky mají v termínu `branch_closures`) nebo „V tyhle dny je vše obsazené“ a tlačítko „Vybrat jiný termín“. Selhaná kontrola = chybový stav se „Zkusit znovu“, ne „vše obsazené“.
- **Pořadí se míchá při každé návštěvě** (přepnutí záložky, návrat do appky po pauze); návrat zpět z detailu ukáže stejnou motorku.
- **Motorka z poslední výpůjčky se už nedává dopředu** — má jen štítek „Znovu“, kde ji míchání zrovna umístí.
- **Bez tlačítka profilu nahoře** (Domů i Motorky): zdvojovalo záložku Profil spodního menu, která dál ukazuje počet nepřečtených zpráv; logo má celou šířku.
- **Tři řádky na Domů** („Žádná aktivní rezervace“, „Spočítat přesnou cenu“, „Zaznamenat jízdu“) mají stejné tmavé neonové dlaždice 40 px; „Spočítat přesnou cenu“ bez termínu předvyplní kalkulačku jen motorkou.

### Spodní menu a ovládání
- **Aktivní záložka = plná neonová „pilulka“ se svatozáří** jako v původní appce (po přechodu 3× zvolna „dýchá“, pak klid; bez animací při omezení pohybu). Pilulka už nebere barvu hodnosti — **hodnost jen na prstenci Profilu** (aktivní Profil: prstenec na tmavém kotouči).
- **Motorka = Material ikona `two_wheeler`** (rounded) všude v novém vzhledu (menu, dlaždice, zástupné obrázky, jízdy, SOS).
- **Jedna položka na jedno švihnutí** ve všech přichytávacích seznamech (Domů, Motorky, Trasy, nabídka na Domů, pager detailu motorky), i rychlé švihnutí posune jen o jednu; platí i při omezení pohybu.
- **Šipka nahoru** (neonový kotouč 44 px „Nahoru“) se ukáže po opuštění první položky; na Domů vedle AI tlačítka, jinde v rohu; klepnutí = návrat nahoru.
- **Štítek pobočky vpravo nahoře na fotce motorky** (neonový čip „pobočka · samoobsluha / s obsluhou“, při nedostatku místa jen název a režim se přesune do štítků karty) — Domů, Motorky, hero detailu.

### Filtr motorek
- **Termín a pobočka nejsou filtr** — nepočítají se do počtu ani do „Zrušit vše“ (starý vzhled počítá jako dřív).
- **Klidný stav:** „Filtr motorek“, „Všechny motorky“, tlačítko „Filtrovat“. **Zapnuté filtry nahlas:** zelená karta „Filtry zapnuté (n)“, „Nevidíš všechny motorky“, každý filtr jako čip s ✕ (✕ zruší jen ten filtr), „Zrušit vše“; na Motorkách navíc zelený proužek nahoře. Prázdný výsledek: „Filtrům nic neodpovídá“ + „Zrušit filtry (n)“.
- **Nabídka na Domů se řídí filtry** (jen zobrazení; dostupnost, ceny a rezervace beze změny) a ukazuje pilulku „FILTRY ZAPNUTÉ (n)“; když filtrům nic neodpovídá, ukáže všechny motorky bez pilulky.

### Trasy
- **Jedna trasa na obrazovku** (celoobrazovková tmavá karta), Zpět vrátí na naposledy viděnou trasu.
- **Do strany = fotky téže trasy:** titulní fotka s malým náčrtem, velký náhled trasy po silnicích, pak fotky míst trasy; trasa bez fotek ukáže jen velký náhled.
- **Štítek „Okruh“ na kartě v seznamu není** (v detailu trasy zůstává).
- Nový panel nástrojů (Filtry, Řadit, Mapa tras) a hlasitá karta „Filtry zapnuté (n)“ jako u motorek; hledání, řazení, mapa, segmenty, záznam jízdy a detail beze změny funkce.

### Fotka a video motorky
- **Nejdřív fotka, po cca 5 s bez posouvání video — jen na Wi‑Fi** (ztlumené, nepřeruší hudbu zákazníka, v appce vždy jen jeden přehrávač). **Na mobilních datech zůstane fotka s tlačítkem „Pustit video“.** Platí pro kartu v seznamu i hero detailu.
- **Samostatná sekce „Video“ v detailu nového vzhledu je odstraněná** (žádný druhý přehrávač ani dvojí stahování). Starý vzhled beze změny.

### Kalendáře
- **Zavřené dny mají vlastní šedomodrý odstín** (nedají se vybrat; obsazené dny zůstávají šrafované a přeškrtnuté, kalendář filtru bez rezervací nemá v legendě „Obsazeno“): kalendář motorky na Domů i kalendář Motorek v novém vzhledu ukazují dny, kdy jsou zavřené všechny pobočky, kde zákazník může půjčit (s vybranou pobočkou jen ta), z `branch_closures`. Kalendář motorky má legendu a při volném dni až v pozdějším měsíci tlačítko „Přejít na <datum>“.

### Otevřené body (rozhodne majitel)
- „Dýchání“ svatozáře menu je omezené na 3 nádechy (nekonečná smyčka by stále běžela).
- Zvýraznění záložky v rezervačním formuláři/platbě a ořez fotky v hero platby nejsou součástí 5.0.1.
