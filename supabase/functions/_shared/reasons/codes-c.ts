// ===== _shared/reasons/codes-c.ts — kód odmítnutí → [rodina textu pro zákazníka, text pro obsluhu] (no_free_address … request_failed) =====
export const CODES_C = {
  'no_free_address': [
    'unavailable',
    'Došly volné adresy peněženky pro minci. Doplní je další běh; trvá-li to, ověřte klíč mince (jen majitel).'
  ],
  'no_free_amount': [
    'unavailable',
    'Nepodařilo se najít volnou jedinečnou částku pro platbu na sdílenou adresu. Zkuste za chvíli znovu.'
  ],
  'no_money': [
    'refund_none',
    'Na požadavek nepřišly žádné peníze — není co potvrzovat ani vracet.'
  ],
  'no_recipient': [
    'email',
    'E-mail nemá komu odejít (chybí adresa zákazníka). Doplňte e-mail v profilu.'
  ],
  'no_state': [
    'unavailable',
    'Stav synchronizace krypto pro síť neexistuje. Spusťte synchronizaci / ověřte nastavení mince.'
  ],
  'no_stripe_customer': [
    'unavailable',
    'Zákazník nemá účet ve Stripe (platba kartou tu neproběhla). Kartové kroky nejdou; použijte převod.'
  ],
  'no_stripe_payment': [
    'refund_staff',
    'Rezervace nemá platbu kartou — vratka přes Stripe nejde. Vraťte převodem (dobropis vystaví ruční vratka).'
  ],
  'no_surcharge_pending': [
    'nothing_to_pay',
    'Žádný doplatek nečeká na úhradu.'
  ],
  'no_xpub': [
    'crypto_off',
    'Mince nemá nastavený veřejný klíč peněženky. Zadává ho jen majitel ve Velínu.'
  ],
  'not_a_boolean': [
    'tech',
    'Hodnota nastavení musí být ano / ne.'
  ],
  'not_a_date': [
    'tech',
    'Hodnota nastavení musí být datum.'
  ],
  'not_a_number': [
    'tech',
    'Hodnota nastavení musí být číslo.'
  ],
  'not_a_shortening': [
    'dates',
    'Nový termín není kratší než původní — pro prodloužení použijte úpravu s doplatkem.'
  ],
  'not_allowed': [
    'forbidden',
    'Akce není v této situaci povolená (stav nebo role). Ověřte stav záznamu.'
  ],
  'not_an_integer': [
    'tech',
    'Hodnota nastavení musí být celé číslo.'
  ],
  'not_annual': [
    'sub_billing',
    'Akce je jen pro předplatné s roční úhradou.'
  ],
  'not_applicable': [
    'delivery_na',
    'Předplatné na tuto rezervaci použít nelze (jen výbava, náhradní motorka, test).'
  ],
  'not_authorized': [
    'forbidden',
    'Volající není oprávněn (chybí role nebo vlastnictví).'
  ],
  'not_cancelled': [
    'restore',
    'Rezervace není zrušená, není co obnovovat.'
  ],
  'not_categorised': [
    'wrong_status',
    'Bankovní pohyb není zařazený jako „jiná platba“, zařazení proto nejde zrušit. Ověřte stav pohybu ve Finance → Banka.'
  ],
  'not_found': [
    'not_found',
    'Záznam neexistuje nebo k němu volající nemá přístup.'
  ],
  'not_in_conflict': [
    'no_change',
    'Rezervace není v rozporu s předplatným, není co řešit.'
  ],
  'not_monthly': [
    'sub_billing',
    'Akce je jen pro předplatné s měsíční úhradou.'
  ],
  'not_owner': [
    'forbidden',
    'Záznam patří jinému zákazníkovi.'
  ],
  'not_paid': [
    'wrong_status',
    'Rezervace není zaplacená; akce (výměna, úprava s vratkou) jde jen u zaplacené.'
  ],
  'not_pending': [
    'wrong_status',
    'Požadavek už nečeká (je potvrzený, zrušený nebo prošlý).'
  ],
  'not_ready': [
    'crypto_off',
    'Mince není připravená k zapnutí (chybí klíč, adresy nebo kurz). Doplňte nastavení.'
  ],
  'not_restorable': [
    'restore',
    'Rezervaci už obnovit nelze (termín, obsazená motorka nebo limit obnovení).'
  ],
  'not_subscription': [
    'sub_none',
    'Rezervace není z předplatného; akce pro předplatné se na ni nevztahuje.'
  ],
  'not_upgrade': [
    'sub_not_upgrade',
    'Zvolený tarif není vyšší než současný. Nižší tarif až od dalšího období.'
  ],
  'not_verified': [
    'verification',
    'Zákazník nemá ověřený účet / doklady.'
  ],
  'not_web_booking': [
    'forbidden',
    'Akce je jen pro rezervace vytvořené na webu.'
  ],
  'not_xpub': [
    'address',
    'Vložená hodnota není rozšířený veřejný klíč (xpub). Nikdy nevkládejte soukromý klíč.'
  ],
  'note_required': [
    'tech',
    'Akce vyžaduje poznámku s důvodem. Doplňte ji.'
  ],
  'nothing_to_credit': [
    'refund_none',
    'Není co dobropisovat — vše už bylo dobropisováno.'
  ],
  'nothing_to_pay': [
    'nothing_to_pay',
    'Není co platit (částka 0 nebo už uhrazeno).'
  ],
  'nothing_to_refund': [
    'refund_none',
    'Není co vracet — nic nebylo zaplaceno, nebo už je vše vráceno.'
  ],
  'open_requests': [
    'crypto_conflict',
    'Minci / peněženku nejde změnit, dokud na ni čekají otevřené platební požadavky. Počkejte na jejich dokončení nebo je zrušte.'
  ],
  'options_failed': [
    'unavailable',
    'Nabídku krypto plateb se nepodařilo načíst. Zkuste znovu.'
  ],
  'order_changed': [
    'price_changed',
    'Objednávka se od vystavení platby změnila. Vystavte novou platbu.'
  ],
  'order_not_found': [
    'not_found',
    'Objednávka neexistuje nebo nepatří zákazníkovi.'
  ],
  'other_payments_unavailable': [
    'unavailable',
    'Stav ostatních plateb rezervace se nepodařilo zjistit; vratka se z opatrnosti neprovedla. Zkuste znovu.'
  ],
  'other_request_has_money': [
    'crypto_conflict',
    'Na jiný požadavek téže platby už přišly peníze (ID je v odpovědi). Nejdřív vyřešte ten.'
  ],
  'out_of_range': [
    'dates',
    'Hodnota je mimo povolený rozsah.'
  ],
  'outside_cz': [
    'location',
    'Místo přistavení je mimo Česko. Přistavujeme jen v ČR.'
  ],
  'overlap': [
    'overlap',
    'Termín se kryje s jinou rezervací (zákazníka nebo motorky).'
  ],
  'own_address': [
    'address',
    'Jako adresa pro vratku byla zadána vlastní adresa peněženky MotoGo24. Zadejte adresu zákazníka.'
  ],
  'paid_mismatch': [
    'price_changed',
    'Zaplacená částka neodpovídá aktuální ceně změny. Ověřte doplatek; rozdíl vraťte nebo doúčtujte.'
  ],
  'past_date': [
    'dates',
    'Datum je v minulosti. Zvolte dnešní nebo pozdější.'
  ],
  'payment_required': [
    'swap_pay_first',
    'Výměna motorky má doplatek a volající není obsluha — zápis bez platby server odmítl, nic se nezměnilo. Zákazník má dokončit platbu (web / appka); výměnu bez platby smí zapsat jen obsluha a doplatek pak vybere na pobočce.'
  ],
  'payment_in_progress': [
    'in_progress',
    'K rezervaci běží jiná platba. Počkejte na její dokončení (nebo vypršení), pak zopakujte.'
  ],
  'plan_unavailable': [
    'plan_unavailable',
    'Tarif neexistuje nebo není aktivní.'
  ],
  'price_changed': [
    'price_changed',
    'Cena se od nacenění změnila. Naceňte znovu a zákazníkovi ukažte novou částku.'
  ],
  'promo_unavailable': [
    'promo',
    'Slevový kód nejde ověřit nebo použít (neplatný, vyčerpaný, služba nedostupná).'
  ],
  'rate_limited': [
    'rate',
    'Příliš mnoho požadavků z jednoho zdroje. Počkejte a zopakujte.'
  ],
  'rate_stale': [
    'asset',
    'Kurz mince je starý — platbu nejde nacenit. Ověřte zdroj kurzů (crypto-sync).'
  ],
  'reason_not_allowed': [
    'forbidden',
    'Tento důvod vratky smí použít jen server / obsluha.'
  ],
  'refund_exists': [
    'refund_pending',
    'Vratka pro tuto platbu už existuje. Nezakládejte druhou.'
  ],
  'refund_failed': [
    'refund_staff',
    'Vratka se nepodařila (chyba Stripe nebo databáze). Nic se nevrátilo dvakrát; ověřte stav ve Stripe a ve Finance, pak zopakujte nebo vraťte převodem.'
  ],
  'refund_needs_staff': [
    'refund_staff',
    'Vratku nejde provést automaticky — čeká na obsluhu (Finance → Vratky).'
  ],
  'refunded_status_mismatch': [
    'refund_staff',
    'Stripe hlásí jinou vrácenou částku, než čeká systém. Ověřte platbu ve Stripe před další vratkou.'
  ],
  'renewal_already_paid': [
    'sub_renewal_paid',
    'Další období je už zaplacené; změna tarifu / úhrady až po jeho začátku.'
  ],
  'request_conflict': [
    'crypto_conflict',
    'K platbě už existuje jiný otevřený krypto požadavek. Zákazník ho dokončí nebo zruší.'
  ],
  'request_failed': [
    'unavailable',
    'Platební požadavek se nepodařilo založit. Zkuste znovu.'
  ]
};
