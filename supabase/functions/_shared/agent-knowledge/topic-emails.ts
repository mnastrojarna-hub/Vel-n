// ===== _shared/agent-knowledge/topic-emails.ts =====
// Téma „e-maily a zprávy“ pro get_knowledge (2026-12-17): mapa zpráv k rezervaci, platbám (QR / převod,
// kryptoměna), předplatnému a výbavě. Vyčleněno z hard-rules bod 28 a doplněno o šablony subscription_*,
// crypto_* a QR mimo rezervaci motorky. Slouží k VÝKLADU — co reálně odešlo, ověřuje nástroj.
export const EMAILS_TOPIC_CS = `E-MAILY A ZPRÁVY MOTOGO24 — MAPA (pořadí, předmět, kdy přijde, v jaké fázi zákazník je, co má udělat). Konkrétní rezervaci vždy ověř nástroji; mapa neříká, že něco odešlo. Zprávy k rezervaci chodí e-mailem a přihlášenému zákazníkovi i do aplikace (Zprávy); kódy navíc SMS / WhatsApp. Webové varianty šablon mají předponu \`web_\`.

FÁZE 1 — REZERVACE VYTVOŘENA, NEZAPLACENO:
- „Dokončete svou rezervaci #…“ (\`web_booking_abandoned\` / \`booking_abandoned\`): sama asi čtvrt hodiny po vytvoření nezaplacené rezervace — webové vždy, z aplikace jen z nové verze aplikace, když server drží okno na zaplacení (get_payment_options → deadlines). Z aplikace odkaz otevře platbu té rezervace přímo v aplikaci (bez aplikace web). Nepřijde, když zákazník rezervaci sám zrušil nebo zvolil QR / převod či kryptoměnu. Tlačítko „Dokončit rezervaci“ (vrátí na krok platby) + zálohová faktura. NEZNAMENÁ zaplaceno. Co dělat: dokončit platbu, dokud rezervace drží termín.
- „Platební údaje k rezervaci #… — QR / bankovní převod“ (\`booking_qr_payment\`; u výpůjčky výbavy \`booking_qr_payment_gear\`): hned po volbě QR / převodu. Obsahuje QR, číslo účtu, IBAN, variabilní symbol, částku a lhůtu + zálohovou fakturu. NEZNAMENÁ zaplaceno — čeká se na připsání. Co dělat: zaplatit do lhůty se SPRÁVNÝM VS; potvrzení pak přijde SAMO, obvykle do několika minut od připsání na účet.
- E-mail s údaji k platbě kryptoměnou (\`crypto_payment\`; jen když je krypto zapnuté): po volbě kryptoměny — částka v minci, adresa, platnost nabídky. NEZNAMENÁ zaplaceno. Co dělat: poslat přesnou částku ve správné síti do konce platnosti.

FÁZE 2 — ZAPLACENO, DOKLADY JEŠTĚ CHYBÍ:
- „Doklad o přijaté platbě“ (\`invoice_payment_receipt\`, web \`web_invoice_payment_receipt\`): hned po platbě kartou; u QR / převodu po automatickém spárování platby; u kryptoměny po potvrzení sítí. Přílohy: zálohová faktura + doklad o platbě. ZNAMENÁ ZAPLACENO. Co dělat: doplnit doklady (fotky OP líc + rub nebo pasu a ŘP líc + rub) — bez nich nepřijde potvrzení ani kódy.
- „Doplňte doklady k rezervaci“ (\`booking_missing_docs\`, web \`web_booking_missing_docs\`): připomínka asi půl hodiny po zaplacení, pokud doklady chybí (jen samoobslužné vyzvednutí; ne přistavení, obslužná pobočka ani stroje skupiny N).

FÁZE 3 — ZAPLACENO + DOKLADY = KOMPLETNÍ:
- „Potvrzení rezervace“ (\`web_booking_reserved\`): přílohy nájemní smlouva + VOP. S ním (nebo zvlášť \`web_door_codes\`) přijdou PŘÍSTUPOVÉ KÓDY (u pobočky s bránou jako první kód schránky s klíčem od brány). Fáze: připraveno k vyzvednutí.

KDYKOLI DÁL:
- „Úprava rezervace“ (\`web_booking_modified\`): po každé změně (termín, motorka, místo); tabulka původní × nové; při doplatku rozdílový doklad, při vratce dobropis.
- E-mail s platebními údaji k doplatku úpravy — QR / převod (\`booking_change_qr_payment\`): když zákazník u úpravy s doplatkem zvolí QR / převod. Změna se provede AŽ PO připsání doplatku; lhůta je v e-mailu (délka: get_payment_options → deadlines.booking_change) — po ní žádost o změnu propadne a rezervace zůstane, jak byla.
- Zpráva „Nové přístupové kódy“: po změně motorky / pobočky nebo po výměně motorky.
- „Storno rezervace“ (\`web_booking_cancelled\`): po zrušení; příloha dobropis; vratka podle storno podmínek (get_cancel_terms / VOP). Nezaplacenou rezervaci, která propadla, systém zruší a termín uvolní.
- „Děkujeme / konečná faktura“ (\`web_booking_completed\`): po vrácení motorky. Příloha konečná faktura + žádost o recenzi. Slevový kód \`VRACENI-…\` na příští výpůjčku v něm je JEN u běžné placené rezervace motorky a jen u prvních několika dokončených výpůjček zákazníka — NENÍ u výpůjčky z předplatného, u navazující části po výměně motorky, u náhradní motorky ani u výpůjčky jen výbavy. Když ho zákazník v e-mailu nemá, není to chyba; neslibuj ho.
- „Reset hesla“ (\`recovery_otp\`): jen na žádost; kód s krátkou platností.

E-SHOP A POUKAZY:
- Potvrzení objednávky; u QR / převodu e-mail s platebními údaji k objednávce (\`shop_qr_payment\`) — objednávka / poukaz se vyřídí až po připsání platby (automaticky podle VS; lhůta je v e-mailu; délku vrací get_payment_options → deadlines.shop_voucher_subscription). Digitální poukaz přijde e-mailem po zaplacení.

KRYPTOMĚNA — VRATKA (jen když se platilo kryptem):
- Výzva k zadání adresy pro vratku (\`crypto_refund_address\`): odkaz na stránku, kde zákazník zadá adresu své peněženky (odkaz má omezenou platnost; propadlý obnoví obsluha). Odkaz ani adresu nikdy nepřeposílej ani nepotvrzuj.
- Oznámení o odeslané vratce (\`crypto_refund_sent\`): obsluha vratku odeslala; obsahuje částku a označení transakce.

PŘEDPLATNÉ (šablony \`subscription_*\`; chodí e-mailem a do aplikace):
- Koupě a platby: \`subscription_confirmed\` (předplatné aktivní + smlouva), \`subscription_payment_request\` (platební údaje pro QR / převod), \`subscription_payment_receipt\` (doklad o platbě období / jednorázové platby), \`subscription_upgraded\` (vyšší tarif + dodatek), \`subscription_switch_monthly\` (přechod na měsíční úhradu).
- Obnovení: \`subscription_renewal_notice\` (blíží se konec období a automatické obnovení), \`subscription_renewal_off_notice\` (obnovení je vypnuté — předplatné skončí), \`subscription_auto_renew_off\` (potvrzení vypnutí), \`subscription_renewed\` (obnoveno), \`subscription_renewal_failed\` (platba obnovení se nepovedla — lhůta na nápravu).
- Problémy s platbou: \`subscription_payment_failed\` (stržení z karty se nepovedlo), \`subscription_card_lost\` (karta už nejde použít — zadat novou), \`subscription_reminder_2\` (další upomínka), \`subscription_suspended\` (čerpání pozastaveno do úhrady), \`subscription_final_notice\` (poslední výzva), \`subscription_accelerated\` (zesplatnění zbytku závazku), \`subscription_payment_reversed\` (banka platbu vrátila zpět), \`subscription_resumed\` (po úhradě zase aktivní).
- Konec: \`subscription_withdrawn\` (odstoupení přijato), \`subscription_refund_sent\` (vratka odeslána), \`subscription_ended\` (předplatné skončilo), \`subscription_revived\` (pozdní platba ho obnovila), \`subscription_conflict\` (výpůjčku z předplatného nešlo potvrdit — nabídka pokračovat za běžnou cenu nebo zrušit).
- Co dělat, je v každé zprávě; zákazníka naveď do správy předplatného (web Moje předplatné / aplikace). Částky a data čti z nástroje, ne z mapy.

VÝPŮJČKA VÝBAVY BEZ MOTORKY: stejné fáze a typy zpráv s texty o výbavě — po platbě výzva k nahrání DOKLADU TOTOŽNOSTI, zpráva s kódy má jen kód šatny (+ případně kód schránky brány), po vrácení konečná faktura bez slevového kódu.

ŽELEZNÉ PRAVIDLO: příchod e-mailu ≠ zaplaceno. Zaplaceno dokazuje jen doklad o přijaté platbě nebo stav „paid“ z nástroje — NE výzva k dokončení ani e-mail s platebními údaji.

PŘESNÉ PŘEDMĚTY E-MAILŮ (výchozí znění; obsluha je může ve Velínu upravit — když zákazník vidí jiný předmět, neznamená to chybu). Odesílatel je vždy noreply@motogo24.cz; odpověď na e-mail dojde na info@motogo24.cz:
- Nedokončená rezervace: „Dokončete svou rezervaci č. … motocyklu u MotoGo24“ (chybí-li platba i doklady: „Dokončete rezervaci č. … — chybí platba a doklady“).
- Platební údaje pro převod: „Platební údaje k rezervaci #… — QR / bankovní převod“; doplatek úpravy: „Doplatek k rezervaci #… — QR / bankovní převod“; výbava: „Platební údaje k výpůjčce výbavy #… — QR / bankovní převod“; e-shop / poukaz / předplatné: „Platební údaje k objednávce … — QR / bankovní převod“.
- Zaplaceno: „Platba přijata — rezervace č. …, nahrajte doklady — MotoGo24“.
- Připomínka dokladů: „Nahrajte doklady k rezervaci č. … — MotoGo24“.
- Potvrzení: „Vaše rezervace č. … motocyklu u MotoGo24 je potvrzena“ (v příloze smlouva a obchodní podmínky).
- Kódy: „Přístupové kódy k pobočce — rezervace č. …“.
- Změna: „Změna rezervace č. … — MOTO GO 24“ (s doplatkem „Úprava rezervace č. … — doplatek … Kč — MOTO GO 24“, s vratkou „Úprava rezervace č. … — vrácení platby — MOTO GO 24“).
- Storno: „Vaše rezervace č. … motocyklu u MotoGo24 byla úspěšně stornována“.
- Po vrácení: „Děkujeme za využití služeb MotoGo24“ (konečná faktura).
- Zapomenuté heslo: „Obnovení hesla — ověřovací kód“.
- Poukaz: „Váš dárkový poukaz od MotoGo24“. Objednávka e-shopu: „Objednávka č. … přijata — MOTO GO 24“, „Objednávka č. … odeslána — MOTO GO 24“.
- Výbava bez motorky: „Platba za výpůjčku výbavy č. … přijata — MotoGo24“ → „Nahraj doklad totožnosti k výpůjčce výbavy č. … — MotoGo24“ → „Výpůjčka výbavy č. … je potvrzená — MotoGo24“ (smlouva v příloze) → „Přístupové kódy k výpůjčce výbavy č. … — MotoGo24“ → „Díky za výpůjčku výbavy č. … — MotoGo24“; nedokončená: „Dokonči výpůjčku výbavy č. … — MotoGo24“.
- Předplatné: „Vítejte v MotoGo24 Předplatném — tarif … je aktivní“ (smlouva + doklad v příloze), „Platba za předplatné … — …“, „Splátka …/12 zaplacena — MotoGo24 Předplatné“, „Platbu za předplatné se nepodařilo provést“, „Vaše předplatné se … obnoví na další rok“, „Předplatné obnoveno do …“, „Vaše předplatné končí …“, „Potvrzení odstoupení od smlouvy“.
- POTVRZENÍ SMLOUVY: smlouvu zákazník nepodepisuje zvlášť — uzavírá ji zaškrtnutím souhlasu ve formuláři a zaplacením; znění mu přijde e-mailem v příloze potvrzení (motorka i výbava až po nahrání dokladů, předplatné po zaplacení). Při převzetí pak podepisuje jen předávací protokol (samoobslužná pobočka: prstem na displeji; obslužná: s obsluhou).`;
