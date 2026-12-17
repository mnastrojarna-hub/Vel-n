# P7 — MotoGo24 Předplatné: texty stránky, srovnání tarifů, informační leták, časté dotazy

Česká předloha (zdroj pro 8 jazyků). Ceny, délky, pauzy a pobočky se do textů DOSAZUJÍ ze serveru (`get_subscription_offer()`) — čísla níže jsou výchozí hodnoty pro představu. Žádné sliby úspory v korunách (kalkulačka není) a žádné počty poboček napevno. Vykání na webu a v e‑mailech; v appce stejný styl jako zbytek appky.

## 1. Stránka `/predplatne` — bloky
**Úvod.** Nadpis: „Motorka, kdykoli máte chuť. Za jednu měsíční cenu.“ Podnadpis: „MotoGo24 Předplatné: všechny motorky z naší nabídky, výbava pro dva a neomezený počet výpůjček. Žádné přepočítávání kilometrů, žádná kauce.“ Tlačítko: „Vybrat tarif“. Drobně: „Od 4 490 Kč měsíčně · závazek 12 měsíců“.

**Jak to funguje.** 1) *Vyberete tarif* — START, STANDARD nebo PREMIUM; platíte měsíčně kartou, nebo ročně se slevou. 2) *Rezervujete jako vždy* — na webu nebo v aplikaci; místo ceny uvidíte „Hrazeno předplatným — 0 Kč“. 3) *Jezdíte, kolikrát chcete* — po každé jízdě krátká pauza a můžete znovu.

**Tarify (3 karty; přepínač Měsíčně / Ročně −8 %).**
- **START** — „Na víkendové vyjížďky.“ 4 490 Kč měsíčně. Výpůjčka až 2 dny · pauza 9 dní · samoobslužné pobočky. [Chci START]
- **STANDARD** *(štítek „Nejoblíbenější“)* — „Na prodloužené víkendy a výlety.“ 7 790 Kč měsíčně. Výpůjčka až 4 dny · pauza 9 dní · samoobslužné pobočky. [Chci STANDARD]
- **PREMIUM** — „Motorka skoro pořád.“ 16 890 Kč měsíčně. Výpůjčka až 7 dní · pauza 7 dní · všechny pobočky včetně poboček s obsluhou. [Chci PREMIUM]
Pod kartami: „Ve všech tarifech: všechny motorky, na které máte řidičák · neomezený počet výpůjček · bez limitu kilometrů · výbava pro řidiče i spolujezdce v ceně · zvýhodněné přistavení na adresu · až 3 rezervace dopředu.“ U roční volby: „Zaplatíte najednou {roční cena} Kč a ušetříte {úspora} Kč. Platit můžete kartou, převodem i kryptoměnou.“

## 2. Srovnávací tabulky
**Tarify vedle sebe**
| | START | STANDARD | PREMIUM |
|---|---|---|---|
| Cena měsíčně | 4 490 Kč | 7 790 Kč | 16 890 Kč |
| Cena ročně (sleva 8 %) | 49 570 Kč | 86 002 Kč | 186 466 Kč |
| Nejdelší jedna výpůjčka | 2 dny | 4 dny | 7 dní |
| Pauza mezi výpůjčkami | 9 dní | 9 dní | 7 dní |
| Jak často to vychází | dvoudenní jízda zhruba každých 11 dní | čtyřdenní výlet zhruba každých 13 dní | týden jezdíte, týden pauza |
| Samoobslužné pobočky | ✔ | ✔ | ✔ |
| Pobočky s obsluhou | — | — | ✔ |
| Přistavení na adresu — cena za km (běžně 40 Kč) | 30 Kč | 20 Kč | 10 Kč |
| Přistavení i ze samoobslužné pobočky | ✔ | ✔ | ✔ |
| Všechny motorky z nabídky | ✔ | ✔ | ✔ |
| Počet výpůjček | bez omezení | bez omezení | bez omezení |
| Kilometry | bez limitu | bez limitu | bez limitu |
| Výbava řidiče a spolujezdce | v ceně | v ceně | v ceně |
| Rezervací dopředu | 3 | 3 | 3 |
| Přechod na vyšší tarif | kdykoli | kdykoli | — |

**Předplatné, nebo jednotlivé půjčení?**
| | Jednotlivé půjčení | Předplatné |
|---|---|---|
| Cena | podle ceníku za každý den | jedna cena, ať jezdíte jakkoli často |
| Výbava spolujezdce a boty | za příplatek | v ceně |
| Výběr motorky | každá zvlášť podle ceníku | kterákoli z nabídky za stejné předplatné |
| Přistavení na adresu | 40 Kč za km, jen z poboček s obsluhou | 30 / 20 / 10 Kč za km podle tarifu, i ze samoobslužných poboček |
| Délka výpůjčky | libovolná | podle tarifu (delší jízdu si kdykoli půjčíte za běžnou cenu) |
| Závazek | žádný | 12 měsíců |
| Pro koho | jezdím párkrát za sezónu | chci jezdit pravidelně a zkoušet různé stroje |

**Který tarif je pro mě?** *START* — jezdíte hlavně o víkendech, stačí vám den nebo dva a máte blízko samoobslužnou pobočku. *STANDARD* — rádi si uděláte prodloužený víkend nebo pár dní na cestě. *PREMIUM* — chcete týdenní cesty, všechny pobočky a motorku skoro bez přestávky.

## 3. Jak funguje pauza (blok s obrázkem kalendáře + text letáku)
„Po každé jízdě z předplatného následuje pauza, aby se na motorky dostalo i na ostatní. Počítá se ode dne, kdy motorku vrátíte — když ji vrátíte dřív, začne dřív.“
Příklad START (kalendář, květen 2027): „So 1. 5. a Ne 2. 5. jedete · 3.–11. 5. pauza · od St 12. 5. můžete znovu.“ Příklad PREMIUM: „Po–Ne jedete, další týden pauza, pak zase týden v sedle.“
„Nechcete čekat? Během pauzy si můžete půjčit za běžnou cenu — pauzu vám to neprodlouží. A kdy můžete jet příště, vám web i aplikace vždycky ukážou.“

**Co je dobré vědět (poctivě a nahlas).**
- Předplatné se uzavírá na 12 měsíců a platí se celý rok, i když jsou v zimě pobočky zavřené — cena je spočítaná na celý rok, hlavně na sezónu.
- START a STANDARD platí na samoobslužných pobočkách, PREMIUM na všech. Aktuální seznam: {seznam poboček podle typu ze serveru}.
- Motorky se rezervují podle dostupnosti — v oblíbených termínech se vyplatí rezervovat včas (můžete mít až 3 rezervace dopředu).
- Když na rezervaci nedorazíte nebo ji zrušíte méně než 48 hodin předem, pauza běží, jako byste jeli.
- Palivo, případné škody a pokuty se řídí běžnými podmínkami půjčovny.
- Po roce se předplatné samo obnoví na další rok; při platbě kartou strhneme další období automaticky. Obnovení můžete kdykoli vypnout ve správě předplatného; měsíc i týden předem vám to připomeneme. Kdyby platba za další období neprošla, předplatné po 3 dnech skončí a nic nedlužíte.
- Do 14 dnů od koupě můžete od smlouvy odstoupit pár kliknutími. Když při koupi nezaškrtnete, že chcete začít hned, první jízda je možná od 15. dne.
- Přistavení motorky na adresu máte se slevou: základní poplatek jako u běžné rezervace a nižší cena za kilometr podle tarifu. Platí pro všechny vaše výpůjčky (i ty za běžnou cenu), přistavíme i ze samoobslužné pobočky — po celé České republice.
- Slevové kódy, poukazy a věrnostní slevy se s předplatným nesčítají.

**Informační leták (tisk stránky / PDF, 1 list A4 oboustranně).** Strana 1: úvodní nadpis, 3 kroky, tři karty tarifů s cenami, řádek „ve všech tarifech“. Strana 2: tabulka „Tarify vedle sebe“, obrázek pauzy, „Co je dobré vědět“, kontakty a QR kód na `/predplatne`. Vzniká tiskovým stylem z téže stránky (jedny texty, jedna data) — žádný ručně udržovaný soubor.

## 4. Časté dotazy
1. **Můžu si půjčit jakoukoli motorku?** Ano, kteroukoli z nabídky, na kterou máte řidičské oprávnění, na pobočkách svého tarifu.
2. **Kolikrát si můžu půjčit?** Bez omezení. Mezi výpůjčkami je jen pauza podle tarifu.
3. **Co když chci jet déle, než dovoluje tarif?** Delší výpůjčku si půjčíte za běžnou cenu, nebo přejdete na vyšší tarif.
4. **Můžu jezdit se spolujezdcem?** Ano, výbava pro spolujezdce je v ceně.
5. **Platím i v zimě?** Ano, cena je rozložená do 12 měsíců. Kdy jsou pobočky otevřené, najdete u každé pobočky.
6. **Jak se platí?** Měsíčně automaticky z karty, nebo ročně najednou se slevou — kartou, převodem nebo kryptoměnou.
7. **Co když platba z karty neprojde?** Dáme vám vědět a zkusíme to znovu. Kartu změníte ve správě předplatného. Při delším neplacení předplatné pozastavíme.
8. **Můžu tarif změnit?** Na vyšší kdykoli (doplatíte rozdíl), na nižší od dalšího období.
9. **Můžu předplatné zrušit?** Do 14 dnů od koupě odstoupíte bez udání důvodu. Potom běží do konce 12měsíčního období; obnovení na další rok můžete vypnout kdykoli.
10. **Může na moje předplatné jezdit někdo jiný?** Ne, předplatné je osobní a nepřenosné.
11. **Co když motorku vrátím pozdě?** Platí běžné podmínky půjčovny a posune se pauza. Kdyby to narazilo na vaši další rezervaci, ozveme se s řešením.
12. **Dostanu ke každé jízdě smlouvu a potvrzení?** Ano, všechno jako u běžné rezervace — jen s cenou 0 Kč.
13. **Sbírám za jízdy z předplatného věrnostní body?** Ne, věrnostní program se týká placených výpůjček.
14. **Potřebuji kauci?** Ne, MotoGo24 půjčuje bez kauce — i v předplatném.
15. **Kolik stojí přistavení motorky na adresu?** Základní poplatek jako u běžné rezervace a zvýhodněná cena za kilometr: START 30 Kč, STANDARD 20 Kč, PREMIUM 10 Kč (běžně 40 Kč). Sleva platí pro všechny vaše výpůjčky, i ty za běžnou cenu, a jako předplatitel si můžete nechat motorku přistavit i ze samoobslužné pobočky. Přistavujeme po celé České republice.
16. **Kdy můžu poprvé vyjet?** Hned po zaplacení, pokud při koupi zaškrtnete, že chcete začít čerpat hned. Jinak od 15. dne — to je doba, po kterou můžete od smlouvy odstoupit a dostat zpět vše. Rezervaci na 15. den a později si ale můžete vytvořit hned.

## 5. Appka — krátké texty
- Tlačítko na Domů (nepředplatitel): „**Jezdi za jednu měsíční cenu**“ / „MotoGo24 Předplatné · od 4 490 Kč měsíčně“.
- Tlačítko na Domů (předplatitel): „**Předplatné {TARIF}**“ / „Další jízda možná od {datum}“ nebo „Můžeš vyrazit hned“.
- Obrazovka nabídky: nadpis „MotoGo24 Předplatné“, pod ním „Všechny motorky. Výbava pro dva. Kolikrát chceš.“; karty tarifů jako web; rozbalovací „Tarify vedle sebe“, „Jak funguje pauza“, „Co je dobré vědět“, „Časté dotazy“ (stejné texty).
- Rezervace: „Hrazeno předplatným {TARIF}“, „0 Kč“, „Výbava v ceně předplatného“.
- Správa: „Spravovat předplatné“, „Přejít na vyšší tarif“, „Tarif pro další období“, „Automatické obnovení“, „Aktualizovat kartu“, „Uhradit splátku“, „Odstoupit od smlouvy (do {datum})“, „Doklady a smlouva“.
(V appce se zákazníkovi tyká, pokud tak mluví zbytek appky — drž se stylu existujících textů.)

## 6. Pásy a upoutávky na webu
- Úvodní stránka: „Jezdíte často? S předplatným máte všechny motorky za jednu měsíční cenu.“ [Zjistit víc]
- Detail motorky: „Tuhle i všechny ostatní motorky máte v předplatném od 4 490 Kč měsíčně.“
- Stránka poukazů: „Hledáte něco pro sebe? Podívejte se na MotoGo24 Předplatné.“
- Po dokončené placené výpůjčce (e‑mail poděkování, až po zapnutí): jedna věta s odkazem.

## 7. Titulek a popisek stránky
Titulek: „Předplatné na motorky | MotoGo24“. Popisek: „Všechny motorky za jednu měsíční cenu: neomezený počet výpůjček, výbava pro dva, bez kauce a bez limitu kilometrů. Tři tarify od 4 490 Kč měsíčně.“ Cizí jazyky podle pravidla cizojazyčných textů v CLAUDE.md (celostátně, ne jen kraj).
