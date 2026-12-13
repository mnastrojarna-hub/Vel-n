# P4 — Předplatné: co je rozhodnuto, co zbývá potvrdit, rizika

## 1. Rozhodnuto majitelem 2026-12-13 (podrobně P1 §2)
Platí se 12 měsíců i přes zimu · samo se obnovuje, minimální doba rok · nevyužitá rezervace = pauza běží · název MotoGo24 Předplatné · pauza po celých dnech · upomínky → 30 dnů běží → pozastavení → dalších 30 dnů → zesplatnění, vymáhání ručně · u výpůjčky se neplatí nic navíc (výbava řidiče i spolujezdce zdarma) · bez věrnostních bodů · bez ověření karty · roční platba kartou / převodem / QR / kryptem, měsíční jen kartou · koupit smí každý přihlášený 18+ · úpravy rezervací plně dostupné a neobejitelné · správa předplatného samoobslužně (odstoupení do 14 dnů, vyšší tarif kdykoli, nižší až od dalšího období) · bez darování · výpůjčky jen výbavy mimo předplatné · nové pobočky podle typu · bez kalkulačky, místo ní srovnání a leták · smlouva e‑mailem + potvrzení s fakturou · k rezervacím standardní e‑maily a smlouvy s cenou 0 · strop počtu předplatných zatím ne.

## 2. Zbývá potvrdit (provedení NEBLOKUJE — platí uvedená výchozí volba, dokud majitel neřekne jinak)
| # | Otázka | Výchozí volba v plánu | Proč se ptám |
|---|---|---|---|
| 1 | **Přistavení motorky na adresu** u výpůjčky z předplatného: zdarma, za běžnou cenu, nebo nenabízet? | **za běžnou cenu** (`included.delivery='paid'`) | „žádné příplatky“ jste řekl u výbavy; přistavení stojí 1 000 Kč + 40 Kč/km a při neomezeném počtu výpůjček by zdarma bylo drahé. Přepíná se jedním nastavením. |
| 2 | **Obnovení po roce** — rozumím správně: vždy o dalších 12 měsíců se stejnými pravidly; zákazník ho může vypnout do posledního dne? | ano | druhá možnost by byla „po roce měsíc po měsíci s výpovědí“ — to by lidé na zimu rušili |
| 3 | **Obnovení u roční platby** — po roce pošleme výzvu k zaplacení dalšího roku; nezaplatí‑li, předplatné skončí (kartu automaticky nestrhneme). | ano | automatické stržení 50–190 tisíc Kč po roce je časté téma sporů s bankou |
| 4 | Zaškrtnutí „chci začít čerpat hned“ při koupi (kvůli 14denní lhůtě) povinné? | povinné | bez něj by zákazník mohl 14 dní jezdit a pak odstoupit bez placení; potvrdí advokát |
| 5 | Řídit smí jen předplatitel (čl. 3.4 smlouvy)? | ano | vyplývá z „nepřenosné“; běžné podmínky případně dovolují dalšího řidiče |

## 3. Co první verze vědomě neumí (P1 §11)
Výměnu motorky jen na část výpůjčky samoobslužně · prodloužení nad limit tarifu jako „část zdarma + část placená“ · rezervaci přes hranici období před obnovením · samoobslužnou změnu přistavení po vytvoření rezervace · předplatné pro firmy. Vše jde řešit přes obsluhu ve Velínu; doplnit lze v další etapě.

## 4. Připomínky, které zůstávají k úvaze (nic neblokují)
1. START a STANDARD platí jen na samoobslužných pobočkách — stránka i shrnutí před platbou to říkají výslovně a ukazují aktuální seznam poboček.
2. Pauza 9 dní po dvoudenní jízdě vychází na cyklus 11 dní (sobota vyjde každý třetí víkend). Čísla jsou nastavitelná ve Velínu bez programování.
3. Roční platba předem = příjem za službu poskytovanou 12 měsíců; držení kryptoměn — obojí probrat s účetní.
4. Ekonomické předpoklady ze zadání (§6) se uloží jako nastavení; přehled „skutečnost vs. předpoklad“ je další etapa (data se sbírají od začátku: běžná cena každé výpůjčky, dny, km).

## 5. Rizika provedení a ošetření
| Riziko | Ošetření v plánu |
|---|---|
| Obejití pravidel úpravou rezervace (appka i web dnes zapisují `bookings` i přímo; starý hlídač nezaplacené rezervace nehlídá) | vlastní pojistka na tabulce (P2 §3): termín, motorku a ceny výpůjčky z předplatného změní jen funkce s kontrolou pravidel; všechny staré cesty úprav předávají nebo odmítají (P2 §4); testy každé cesty |
| Podvržení nulové ceny / vazby na předplatné při vytvoření | vazbu nastavuje jen `apply_subscription_to_booking`; `process-payment` věří jen jí |
| Souběh dvou rezervací obejde limit 3 / pauzu | zámek na zákazníka |
| Rozbití běžných rezervací, slev, dokladů | do slev se nic nezapisuje; do starých funkcí jen jeden blok na začátek; jádro úprav se nemění; srovnávací testy „před / po“ na stejných datech |
| Stripe pošle událost dvakrát / v jiném pořadí; záměna s běžnou platbou | idempotence dle čísla dokladu Stripe; rozlišení podle druhu relace a metadat; nový samostatný soubor zpracování |
| Stripe sám zruší předplatné nebo dál strhává po zesplatnění | nastavení Stripe (nerušit po neúspěchu) + naše zastavení při zesplatnění; test celé časové osy |
| Triggery e‑shopu (poukazy podle názvu položky, sklad) zareagují na objednávku předplatného | vlastní vazba `subscription_id` / `subscription_purpose`; test „nevznikl poukaz“ |
| Doklady za nulové výpůjčky | pravidlo „0 Kč = žádná faktura“, test |
| Starší verze appky neumí výpůjčku z předplatného upravit | pojistka vrátí srozumitelnou chybu; před zapnutím zvednout povinnou verzi na 5.0.5 |
| Zamítnutí appky v obchodě | samostatný přepínač pro iPhone; platba mimo nákupy v aplikaci jako u rezervací; ověřit aktuální pravidla Apple / Google před odesláním |
| Právní texty (obnovení, zesplatnění, odstoupení, opakované platby) | návrh smlouvy P5 + 10 bodů pro advokáta (P5b §C); přepínače zůstanou vypnuté, dokud smlouvu neschválí |
| Vratka při odstoupení zapadne | jednotný přehled vratek z K4 (odznak, filtr, počítadlo) rozšířený o předplatné |
| Průzkum našel slabinu mimo předplatné: zákaznický účet může u vlastní rezervace přímo přepsat cenové sloupce (hlídač je nekontroluje; ochranou je až kontrola při platbě a strop vratky) | NEŘEŠIT v rámci předplatného; ověřit zvlášť a výsledek říct majiteli — případná oprava je samostatný úkol |

## 6. Co je potřeba od majitele před zapnutím
1. Kontrola smlouvy (P5a + P5b) a předsmluvního shrnutí advokátem; schválení textů e‑mailů (P6) a stránky (P7).
2. Stripe: zapnout zákaznický portál, přidat události k webhooku, nastavit neúspěšné platby (přesný postup dostane v kroku P‑2).
3. Fotky / grafika pro stránku a leták (nebo souhlas se stávajícími fotkami motorek).
4. Účetní: roční platba předem, doklady ke splátkám, pohledávky po zesplatnění.
5. Odpovědi na §2 (jinak platí výchozí volby).
