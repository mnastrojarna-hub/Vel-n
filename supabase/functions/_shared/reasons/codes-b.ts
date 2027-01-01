// ===== _shared/reasons/codes-b.ts — kód odmítnutí → [rodina textu pro zákazníka, text pro obsluhu] (cancel_failed … no_diff) =====
export const CODES_B = {
  'cancel_failed': [
    'tech',
    'Zrušení se nepodařilo zapsat. Zopakujte; při opakování viz debug_log.'
  ],
  'cancellation_in_progress': [
    'in_progress',
    'Storno této rezervace právě běží (zámek). Počkejte na dokončení, neklikejte znovu.'
  ],
  'cancelled_by_staff': [
    'wrong_status',
    'Rezervaci zrušila obsluha; zákazník ji sám obnovit nemůže. Obnovení jen z Velína.'
  ],
  'chain_reserved': [
    'refund_staff',
    'Vratka by sáhla na peníze, které drží jiná část rozdělené rezervace (výměna motorky). Odpověď uvádí, která část kolik drží; vraťte nejvýš zbylou částku.'
  ],
  'change_failed': [
    'tech',
    'Změnu předplatného / rezervace se nepodařilo zapsat. Zopakujte; při opakování viz debug_log.'
  ],
  'confirm_failed': [
    'tech',
    'Potvrzení platby se nepodařilo zapsat. Platba může být přijatá — ověřte ji a potvrďte ručně.'
  ],
  'confirm_required': [
    'consents',
    'Akce vyžaduje výslovné potvrzení (parametr confirm). Zopakujte s potvrzením.'
  ],
  'consents_required': [
    'consents',
    'Chybí povinné souhlasy (podmínky předplatného / VOP). Zákazník je musí odsouhlasit.'
  ],
  'contract_failed': [
    'tech',
    'Smlouvu o předplatném se nepodařilo vygenerovat. Zopakujte; šablonu ověřte ve Velínu → Dokumenty.'
  ],
  'cooldown': [
    'crypto_off',
    'Po změně klíče peněženky platí 24hodinová ochranná lhůta; minci jde zapnout až po ní (odpověď uvádí čas).'
  ],
  'crypto_flow_unsupported': [
    'crypto_off',
    'Tento druh platby zatím kryptoměnou zaplatit nejde. Zákazník zvolí kartu nebo převod.'
  ],
  'crypto_not_allowed': [
    'crypto_off',
    'Platby kryptoměnou jsou pro tento kanál vypnuté (přepínač crypto_payments_*).'
  ],
  'crypto_refund_failed': [
    'refund_staff',
    'Vratku krypto platby se nepodařilo založit. Založte ji ručně ve Finance → Krypto.'
  ],
  'crypto_refund_not_found': [
    'not_found',
    'Krypto vratka s tímto ID neexistuje. Ověřte ID ve Finance → Krypto.'
  ],
  'crypto_refund_pending': [
    'refund_pending',
    'Vratka krypto platby čeká na odeslání obsluhou (Finance → Krypto → Vratky).'
  ],
  'crypto_unavailable': [
    'crypto_off',
    'Krypto platby nejsou dostupné (chybí SQL / nastavení / kurz). Zákazník zvolí jiný způsob platby.'
  ],
  'customer_overlap': [
    'overlap',
    'Zákazník má v termínu jinou rezervaci. Zvolte jiný termín nebo starší rezervaci zrušte.'
  ],
  'daily_limit_reached': [
    'rate',
    'Zákazník vyčerpal denní limit pokusů. Další pokus až další den.'
  ],
  'date_passed': [
    'dates',
    'Datum je v minulosti. Zvolte dnešní nebo pozdější.'
  ],
  'delivery_payment_required': [
    'sub_delivery_pay',
    'Přistavení u předplatného se platí sazbou tarifu a není uhrazené. Zákazník ho musí zaplatit před zápisem.'
  ],
  'dob_required': [
    'age',
    'V profilu chybí datum narození. Zákazník ho musí doplnit.'
  ],
  'duplicate': [
    'no_change',
    'Stejný záznam už existuje (duplicitní požadavek). Nic se nezaložilo podruhé.'
  ],
  'early_start_blocked': [
    'sub_early',
    'Rezervace začíná dřív, než předplatné platí. Posuňte začátek na dny platnosti předplatného.'
  ],
  'email_exists': [
    'email',
    'E-mail už patří jinému účtu. Zákazník se má přihlásit tímto účtem.'
  ],
  'email_mismatch': [
    'email',
    'E-mail v požadavku nesouhlasí s účtem / rezervací. Ověřte totožnost zákazníka.'
  ],
  'empty': [
    'tech',
    'Požadavek neobsahuje žádná data. Zopakujte se vstupem.'
  ],
  'fill_failed': [
    'unavailable',
    'Zásobník adres peněženky se nepodařilo doplnit. Ověřte klíč mince ve Velínu (jen majitel).'
  ],
  'fio_refund_sent': [
    'refund_pending',
    'Vratka odešla příkazem do Fio banky; čeká na provedení bankou. Nic dalšího není potřeba.'
  ],
  'forbidden': [
    'forbidden',
    'Volající nemá právo (cizí záznam nebo role bez oprávnění).'
  ],
  'foreign_currency_payment': [
    'refund_staff',
    'Platba přišla v cizí měně; automatická vratka nejde. Vraťte ji ručně a ověřte kurz.'
  ],
  'full_verification_required': [
    'verification',
    'Zákazník nemá dokončené ověření totožnosti a dokladů. Musí je dokončit.'
  ],
  'gear_no_delivery': [
    'delivery_na',
    'Výpůjčka jen výbavy nemá přistavení. Vyzvednutí jen na pobočce.'
  ],
  'gear_no_moto': [
    'delivery_na',
    'Výpůjčka jen výbavy nemá motorku — akce pro motorku se na ni nevztahuje.'
  ],
  'internal_error': [
    'internal',
    'Neočekávaná chyba funkce. Podrobnosti v logu funkce / debug_log; nic se nemá opakovat ručně bez ověření stavu.'
  ],
  'invalid_amount': [
    'below_min',
    'Částka je nulová, záporná nebo neplatná. Ověřte částku platby / vratky.'
  ],
  'invalid_input': [
    'tech',
    'Neplatný vstup volání. Zkontrolujte parametry.'
  ],
  'invalid_json': [
    'tech',
    'Tělo požadavku není platný JSON. Chyba klienta — zopakujte.'
  ],
  'invalid_location': [
    'location',
    'Místo přistavení není platné (adresa / souřadnice). Zadejte ho znovu.'
  ],
  'invalid_new_moto': [
    'sub_moto',
    'Nová motorka neexistuje, není aktivní nebo je stejná jako dosavadní. Vyberte jinou.'
  ],
  'invalid_range': [
    'dates',
    'Neplatný rozsah dat (konec před začátkem). Opravte termín.'
  ],
  'late_cancelled': [
    'sub_not_revived',
    'Platba přišla po zrušení rezervace a rezervaci už nešlo obnovit; vratku založil systém. Zkontrolujte ji ve Finance.'
  ],
  'late_started': [
    'refund_staff',
    'Platba přišla až po začátku termínu; čeká na ruční posouzení (potvrdit, nebo vrátit).'
  ],
  'length_mismatch': [
    'dates',
    'Délka nového termínu neodpovídá původní (přesun musí zachovat počet dní).'
  ],
  'license_insufficient': [
    'license',
    'Řidičské oprávnění zákazníka na motorku nestačí. Nabídněte motorku odpovídající skupině.'
  ],
  'location_requires_route': [
    'location',
    'K adrese nejde spočítat trasu (vzdálenost pro cenu přistavení). Upřesněte adresu.'
  ],
  'login_required': [
    'auth',
    'Akce vyžaduje přihlášení zákazníka.'
  ],
  'manual_refund_noop_zero': [
    'refund_none',
    'Ruční vratka na 0 Kč — nic se nevrací ani nevystavuje.'
  ],
  'manual_refund_pending': [
    'refund_pending',
    'Vystaven dobropis; peníze je potřeba poslat ručně převodem (rezervace bez vlastní platby kartou). Odešlete převod a označte jako vyřízené.'
  ],
  'method_not_allowed': [
    'tech',
    'Špatná HTTP metoda (funkce čeká POST).'
  ],
  'missing_booking_id': [
    'tech',
    'V požadavku chybí ID rezervace. Zopakujte volání s ID rezervace.'
  ],
  'missing_change': [
    'wrong_status',
    'K platbě chybí popis změny, kterou má zapsat. Zákazník musí úpravu zadat znovu.'
  ],
  'missing_identifier': [
    'tech',
    'Chybí identifikátor (ID rezervace / objednávky / požadavku).'
  ],
  'missing_inputs': [
    'tech',
    'Chybí povinné vstupy volání. Zkontrolujte parametry.'
  ],
  'missing_request_id': [
    'tech',
    'Chybí ID platebního požadavku. Zopakujte s ID požadavku.'
  ],
  'missing_user_id': [
    'tech',
    'V požadavku chybí ID uživatele. Zopakujte volání s ID zákazníka.'
  ],
  'monthly_card_only': [
    'sub_billing',
    'Měsíční úhradu předplatného lze platit jen kartou. Převod / krypto jen u roční.'
  ],
  'moto_not_found': [
    'not_found',
    'Motorka neexistuje nebo není aktivní.'
  ],
  'moto_overlap': [
    'overlap',
    'Motorka je v termínu obsazená. Nabídněte jiný termín nebo motorku.'
  ],
  'new_moto_unavailable': [
    'sub_moto',
    'Nová motorka není v termínu výměny volná. Vyberte jinou.'
  ],
  'no_change': [
    'no_change',
    'Požadované hodnoty jsou stejné jako současné, nic se nezměnilo.'
  ],
  'no_crypto_payment': [
    'refund_none',
    'K rezervaci / objednávce neexistuje krypto platba, kterou by šlo vrátit.'
  ],
  'no_debt': [
    'nothing_to_pay',
    'Předplatné nemá dluh, není co hradit.'
  ],
  'no_diff': [
    'nothing_to_pay',
    'Úprava nemění cenu — není co doplácet ani vracet.'
  ]
};
