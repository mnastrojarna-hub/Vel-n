# Opraveno 4 — rozhodnutí majitele z 2026-12-29

SQL `20270107a–c` schválil majitel týž den („vcelku schvaluji“).

Zadání: „1 jen nákup budeme počítat cash, odpisy si vede účetní; 4 dodělat, ale zatím nic posílat; jinak vše dodělej.“

| Co | Jak to funguje teď | Kde |
|---|---|---|
| Výdaje | Počítají se jen skutečné nákupy. Odpisy se nikam nepřičítají a Velín je už nevytváří (dřívější zápisy zůstaly, jen se nesčítají). | `lib/revenueUtils.js` (`expenseEntries`), Finance, Analýza, AI Copilot |
| Skóre zákazníka | Až od druhé dokončené půjčky; do té doby „Zatím nehodnoceno“. Výjimka: SOS, pozdní vrácení, reklamace nebo ruční hodnocení. Vzorec beze změny. | `pages/customer/customerScore.js`, SQL `20270107a` |
| E-shop — zrušení | Zboží se vrátí na sklad; u odeslané objednávky se Velín zeptá, jestli balík přišel zpět. Hromadné zrušení odeslané zboží nevrací. Smazání neodeslané objednávky ji nejdřív zruší. | `shopOrderStatus.js` (`cancelOrders`), RPC `admin_cancel_shop_orders`, SQL `20270107b` |
| E-shop — vrácení peněz | „Vrátit peníze na kartu“ v detailu objednávky, celé i po částech, ke každé vratce dobropis. Zákazníkovi odejde e-mail s dobropisem v příloze (zaškrtnuto, jde vypnout); poslat ho jde i později: Doklady → „Poslat zákazníkovi“. Převod se vrací z banky. | `ShopCardRefund.jsx`, `ShopOrderDocs.jsx`, edge `process-refund/order-refund.ts`, `send-invoice-email/credit-note.ts` |
| Daňové podklady | Zrušené: edge `generate-tax`, nepoužívaná obrazovka `TaxTab.jsx` a nástroj AI Copilota. Nikdy nefungovaly. Tabulka `tax_records` zůstala. „Daňové přiznání“ ve Financích se to netýká. | `deploy-functions.yml` (smaže funkci i na serveru) |
| Naplánované kampaně | Server je umí odeslat, ale hlavní vypínač je VYPNUTÝ. Zapíná jen majitel, vypne kdokoli. Kampaně založené před zapnutím neodejdou nikdy; termín starší 12 hodin propadne. | `broadcastSchedule.js`, `ScheduleSwitch.jsx`, SQL `20270107c`, edge `send-broadcast` |
| Ruční hromadné odeslání | Obsluha zvolí „Reklamní sdělení“ (jen se souhlasem, výchozí) nebo „Provozní sdělení“ (všem ve skupině). | `CustomerSearchField.jsx` (`ConsentChoice`) |

Dokud není SQL v databázi: zrušení objednávky jen změní stav a obsluze napíše, že zboží má doplnit ručně; vypínač
kampaní nemá tlačítko a nic se samo neposílá; částečné vratky fungují i s dnešním indexem.

Opraveno cestou: termín naplánované kampaně se ukládal o 1–2 hodiny jinak; zastavená kampaň se po doběhnutí tvářila
jako dokončená; dvě spuštění téže kampaně najednou mohla poslat zprávu dvakrát; vratka kartou končila vždy chybou.

Ověření: 8 testů vratek, 10 zkoušek dopisu k dobropisu a 7 zkoušek rozesílky (nic neodešlo ven), SQL na místní kopii databáze, obrazovky na
podvržených datech. **Nezkoušeno:** skutečná vratka ve Stripe a skutečná rozesílka.
