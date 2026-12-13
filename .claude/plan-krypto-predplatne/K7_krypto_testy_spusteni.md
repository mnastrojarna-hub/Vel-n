# K7 — Krypto platby: ověření, spuštění, rizika

## 1. Co musí udělat majitel (model to udělat nemůže)
1. **Peněženky:** pro firmu založit NOVÉ peněženky (ne osobní), zálohovat obnovovací slova mimo počítač. Pro BTC/LTC/DGB vyvézt veřejný klíč účtu (Exodus: jen desktop → peněženka mince → ⋯ → Export XPub), nebo zvolit režim „jedna adresa“. Pro Tron a Ethereum stačí adresa.
2. **Velín → Finance → Krypto → Peněženky:** vložit klíče / adresy, odsouhlasit 5 zobrazených adres proti peněžence, zapnout mince.
3. **Účetní:** odsouhlasit, že firma přijímá a drží kryptoměny (každý příjem se eviduje kurzem dne, zisk při pozdějším prodeji se daní).
4. **Obchodní podmínky:** doplnit odstavec o platbě kryptoměnou (kurz v okamžiku objednávky, platnost kurzu, vratka v téže kryptoměně kurzem původní platby do 30 dnů, zákazník odpovídá za správnost adresy a sítě). Model připraví návrh textu k odsouhlasení; do `document_templates` / webu jde až po „ano“.
5. Volitelně klíč TronGrid (zdarma) do Supabase secrets jako `TRONGRID_API_KEY` — vyšší limity.
6. App Store: poznámka pro kontrolu (K6 §6).

## 2. Tichý režim pro zkoušku naostro před spuštěním
`get_crypto_payment_options` i edge `crypto-payment` vrací „zapnuto“ také tehdy, když je volající přihlášený **admin** (`is_admin()`), i když je přepínač vypnutý. Majitel se na webu přihlásí svým admin účtem a vyzkouší platbu skutečnými penězi, aniž to vidí zákazníci. (Doplnit do SQL návrhu K2 a edge K3; v appce stejně.)

## 3. Zkušební protokol (provést a zapsat výsledky)
Pro KAŽDOU zapnutou minci malou částkou (50–100 Kč; e‑shop / poukaz nic neblokuje):
| # | Zkouška | Očekávání |
|---|---|---|
| 1 | Poukaz 100 Kč, zaplatit přesně | `pending → detected → paid`; poukaz vystaven; e‑mail; doklad s blokem „Uhrazeno kryptoměnou“; peníze vidět v peněžence |
| 2 | Zaplatit o 0,5 % méně | přijato (tolerance) |
| 3 | Zaplatit o 5 % méně | `review/underpaid`; ve Velínu „Přijmout“ → vyřízeno |
| 4 | Zaplatit po vypršení (zkrátit platnost na 5 min) | e‑shop: přijato; rezervace po autom. zrušení: obnovena, je‑li volno |
| 5 | Dvě platby na jeden požadavek | druhá = duplicitní → `review` → vratka |
| 6 | Platba bez požadavku na pevnou adresu | `unmatched` → Velín nabídne spárování |
| 7 | Rezervace motorky z webu i z appky | drží termín po dobu kurzu; po zaplacení stejné e‑maily / doklady / kódy dveří jako u převodu |
| 8 | Doplatek úpravy (web i appka), přidání kusu výbavy | změna se zapíše až po potvrzení platby |
| 9 | Storno zaplacené rezervace | dobropis, e‑mail s odkazem na adresu, Velín odznak `VRATKA`, po „odesláno“ odznak zmizí a zákazník dostane e‑mail |
| 10 | Vypnutý přepínač | web i appka bez jakékoli zmínky o kryptu; server požadavek odmítne |
| 11 | Výpadek zdroje dat (dočasně špatná adresa služby v nastavení testu) | ostatní mince běží, provozní e‑mail 1×, po obnově se platby dohledají |
Automatické testy: Deno (K3 §7), Flutter (K6 §7), `npm run build` Velínu, `php74_scan` webu.

## 4. Pořadí spuštění
1. SQL schváleno → migrace v `main` (zelený běh „Deploy SQL migrations“; žádné issue `sql-deploy-failed`).
2. Edge funkce + Velín v `main` (přepínače vypnuté → pro zákazníky žádná změna).
3. Majitel nastaví peněženky; tichý režim → zkušební protokol (§3) na webu.
4. Web nahrát na všechny domény (`.zip`).
5. Appka 5.0.5 sestavit, iOS z TestFlightu na skutečném iPhonu, vydat v obou obchodech.
6. Zapnout `crypto_payments_web`; po vydání appek `crypto_payments_app` a `crypto_payments_app_ios`.
7. První týden denně: Finance → Krypto (stav synchronizace, „K vyřešení“, vratky).
Návrat: vypnutí přepínače okamžitě skryje volbu; rozpracované požadavky se dál sledují a dokončí.

## 5. Rizika a jak jsou ošetřena
| Riziko | Ošetření |
|---|---|
| Podvržení adresy (útok na Velín / web) | adresy jen ze serveru; změna peněženky jen superadmin + audit + e‑mail majiteli; QR kreslen lokálně |
| Špatné odvození adres z veřejného klíče → peníze „nikam“ | povinné ověření 5 adres proti peněžence + zkušební platba před zapnutím; testové vektory |
| Peněženka nevidí platby za „mezerou“ 20 adres | přidělování nejnižšího volného indexu, znovupoužití opuštěných, varování ve Velínu; peníze nejsou ztracené (stačí větší mezera v peněžence) |
| Výpadek / omyl veřejné služby s daty | dva zdroje pro BTC; u ostatních ruční spárování; nad 20 000 Kč shoda dvou zdrojů nebo obsluha; nikdy se nepotvrzuje bez potvrzení sítí |
| Dvojí útrata / výměna transakce před potvrzením | „zaplaceno“ až po minimálním počtu potvrzení; „zachyceno“ je jen informace |
| Falešné tokeny | uznává se jen oficiální kontrakt |
| Zákazník pošle jinou sítí / z burzy s poplatkem | velké upozornění u tokenů; nedoplatek do 1 % přijat; jinak obsluha; platba jinou sítí na stejnou adresu je majiteli dostupná, ale systém ji nevidí → ručně |
| Blokování motorek neplatiči | platnost kurzu u rezervací 3 h (nastavitelné), jeden otevřený požadavek na rezervaci |
| Výkyv kurzu | majitel ztrátu přijímá (rozhodnutí 3); kurz se po vytvoření požadavku nemění |
| Zapomenutá vratka | odznak v přehledu, karta na Dashboardu, odznak v menu, lhůta a připomínky (K4) |
| Vratka na špatnou adresu | adresu zadává zákazník 2× + kontrola formátu a mince; nikdy „odkud přišlo“ |
| Smíšené platby (karta + krypto doplatek) při vratce | vést přesně jako dnes karta + převod (`process-refund` `docSums`); zkouška č. 9 i pro smíšený případ |
| Zásah do živé banky / plateb kartou | jediná úprava bankovního kódu = export `afterBookingPaid` s výchozími hodnotami; vše ostatní v nových souborech; kód nečinný bez SQL a bez přepínače |
| Zamítnutí Applem | samostatný přepínač pro iPhone; krypto jen jako platba za fyzickou službu |
| Účetnictví / právo | body 3 a 4 v §1 (rozhoduje majitel s účetní) |

## 6. Hotovo znamená
- Všechny řádky zkušebního protokolu prošly pro každou zapnutou minci (výsledky zapsané do tohoto souboru pod čarou).
- Bankovní a kartové platby beze změny (stávající testy zelené, ruční zkouška převodu a karty).
- STATE_1–6 doplněné; `/CLAUDE.md` má odstavec „Platby kryptoměnou“ (kde co je, pravidla: adresy/klíče jen ve Velínu, přepínače, vratky ručně, jaké cron úlohy běží).
- Majitel dostal: `.zip` webu, pokyn k buildu appky, seznam svých kroků (§1) a návod „co dělat, když…“ (platba k vyřešení, vratka, výpadek).

---
## Záznam zkoušek (doplní provádějící)
