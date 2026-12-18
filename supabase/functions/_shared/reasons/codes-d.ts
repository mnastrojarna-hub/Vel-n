// ===== _shared/reasons/codes-d.ts — kód odmítnutí → [rodina textu pro zákazníka, text pro obsluhu] (required … xpub_type_unsupported) =====
export const CODES_D = {
  'required': [
    'tech',
    'Chybí povinný údaj. Doplňte ho a akci zopakujte.'
  ],
  'restore_limit': [
    'restore',
    'Rezervace už byla obnovena maximální počet krát.'
  ],
  'rpc_failed': [
    'unavailable',
    'Volání databáze selhalo. Zkuste znovu; při opakování ověřte stav databáze a debug_log.'
  ],
  'sales_closed': [
    'sub_sales',
    'Prodej předplatného je vypnutý (přepínač subscription_web / app).'
  ],
  'save_failed': [
    'tech',
    'Uložení se nepodařilo. Zopakujte; při opakování viz debug_log.'
  ],
  'self_service_no_delivery': [
    'sub_self_service',
    'Přistavení ze samoobslužné pobočky je u předplatného vypnuté (app_settings.subscription.self_service_delivery).'
  ],
  'server_error': [
    'internal',
    'Neočekávaná chyba serveru. Viz log funkce / debug_log.'
  ],
  'sold_out': [
    'sub_sold_out',
    'Tarif je pro období vyprodaný (limit počtu předplatných).'
  ],
  'source_mismatch': [
    'refund_staff',
    'Příchozí krypto platba nesouhlasí s požadavkem (zdroj / částka / síť); čeká na ruční posouzení ve Finance → Krypto.'
  ],
  'source_unavailable': [
    'unavailable',
    'Zdroj dat (průzkumník blockchainu / kurzy / Stripe) neodpovídá. Platba se posoudí při dalším běhu.'
  ],
  'stripe_customer_failed': [
    'unavailable',
    'Nepodařilo se založit zákazníka ve Stripe. Zkuste znovu; ověřte dostupnost Stripe.'
  ],
  'stripe_defer': [
    'unavailable',
    'Odklad platby ve Stripe se nepodařil; krok se zopakuje při dalším běhu. Trvá-li, ověřte předplatné ve Stripe.'
  ],
  'stripe_renewal_charge': [
    'unavailable',
    'Stržení obnovy ve Stripe se nepodařilo; zopakuje se. Trvá-li, kontaktujte zákazníka kvůli kartě.'
  ],
  'stripe_reprice': [
    'unavailable',
    'Změna ceny předplatného ve Stripe se nepodařila; zopakuje se. Trvá-li, opravte cenu ve Stripe ručně.'
  ],
  'stripe_stop': [
    'unavailable',
    'Zastavení předplatného ve Stripe se nepodařilo; zopakuje se. Trvá-li, zastavte ho ve Stripe ručně, aby se dál nestrhávalo.'
  ],
  'stripe_subscription_missing': [
    'unavailable',
    'Předplatné nemá odpovídající záznam ve Stripe. Ověřte ve Stripe a propojte / založte znovu.'
  ],
  'sub_branch': [
    'sub_moto',
    'Motorka je na obslužné pobočce, kterou tarif nezahrnuje. Vyberte motorku ze samoobslužné pobočky, nebo vyšší tarif.'
  ],
  'sub_chain_locked': [
    'sub_chain',
    'Rezervace je částí řetězu po výměně motorky; termín / motorku takto měnit nelze. Změnu řešte ručně.'
  ],
  'sub_change_not_allowed': [
    'sub_change_rpc',
    'Tento druh změny u výpůjčky z předplatného není povolen.'
  ],
  'sub_ended': [
    'sub_ended',
    'Předplatné skončilo nebo v termínu neplatí.'
  ],
  'sub_license': [
    'license',
    'Řidičské oprávnění nestačí na motorku z tarifu.'
  ],
  'sub_max_future': [
    'dates',
    'Termín je dál v budoucnu, než tarif dovoluje rezervovat.'
  ],
  'sub_moto_unavailable': [
    'sub_moto',
    'Motorka není v tarifu nebo není v termínu volná.'
  ],
  'sub_no_payment_needed': [
    'nothing_to_pay',
    'Změna z předplatného nevyžaduje platbu — zapíše se bez ní.'
  ],
  'sub_none': [
    'sub_none',
    'Zákazník nemá předplatné, kterého by se akce týkala.'
  ],
  'sub_not_active': [
    'sub_none',
    'Předplatné není aktivní (čeká na platbu, je pozastavené nebo ukončené).'
  ],
  'sub_not_revived': [
    'sub_not_revived',
    'Platba přišla, ale předplatné / rezervaci už nešlo obnovit; systém založil vratku. Zkontrolujte ji a dejte vědět zákazníkovi.'
  ],
  'sub_not_started': [
    'sub_early',
    'Předplatné ještě nezačalo platit.'
  ],
  'sub_outside_validity': [
    'sub_ended',
    'Termín výpůjčky je mimo období platnosti předplatného.'
  ],
  'sub_pause': [
    'dates',
    'Mezi výpůjčkami z předplatného musí být pauza dle tarifu; další výpůjčka může začít až po ní.'
  ],
  'sub_pause_between': [
    'dates',
    'Výpůjčka by skončila příliš blízko další rezervaci z předplatného (pauza dle tarifu).'
  ],
  'sub_payment_overdue': [
    'sub_overdue',
    'Předplatné má neuhrazenou splátku; rezervace a změny jsou do úhrady zablokované.'
  ],
  'sub_pending': [
    'in_progress',
    'Předplatné čeká na první platbu. Po zaplacení se aktivuje.'
  ],
  'sub_too_long': [
    'sub_too_long',
    'Výpůjčka je delší, než tarif dovoluje. Zkraťte ji, nebo vyšší tarif.'
  ],
  'sub_two_steps': [
    'sub_two_steps',
    'Termín a místo přistavení nejdou změnit jedním krokem. Proveďte dvě změny po sobě.'
  ],
  'sub_use_subscription_change': [
    'sub_change_rpc',
    'Výpůjčku z předplatného upravujte přes změnu pro předplatné (subscription_change), ne běžnou úpravou.'
  ],
  'subscription_change_only_via_rpc': [
    'sub_change_rpc',
    'Sloupce předplatného smí zapsat jen server přes RPC (trg_zzy_subscription_guard). Nepřepisujte je ručně.'
  ],
  'subscription_forbidden': [
    'forbidden',
    'Předplatné patří jinému zákazníkovi.'
  ],
  'subscription_nothing_paid': [
    'refund_none',
    'U výpůjčky z předplatného nebylo nic zaplaceno (nájem je v tarifu zdarma) — není co vracet.'
  ],
  'subscription_unavailable': [
    'unavailable',
    'Předplatné není nasazené / dostupné (chybí SQL nebo je vypnuté).'
  ],
  'swap_date_out_of_range': [
    'dates',
    'Datum výměny motorky je mimo termín rezervace.'
  ],
  'sync_begin_failed': [
    'unavailable',
    'Synchronizace krypto plateb se nespustila (zámek / databáze). Zkusí se při dalším běhu.'
  ],
  'target_closed': [
    'refund_staff',
    'Platba přišla na rezervaci, která je už uzavřená (zrušená / dokončená); čeká na ruční posouzení ve Finance.'
  ],
  'target_not_found': [
    'not_found',
    'Cíl platby (rezervace / objednávka / předplatné) neexistuje.'
  ],
  'term_started': [
    'locked_active',
    'Termín už začal, změnu nelze provést.'
  ],
  'token_expired': [
    'crypto_expired',
    'Platnost odkazu / tokenu vypršela. Vystavte nový.'
  ],
  'too_many_requests': [
    'rate',
    'Příliš mnoho požadavků z jednoho zdroje. Počkejte a zopakujte.'
  ],
  'trailer_staffed_only': [
    'delivery_na',
    'Vozík lze půjčit jen z obslužné pobočky.'
  ],
  'tx_not_found': [
    'not_found',
    'Transakce s tímto ID nebyla v síti nalezena. Ověřte ID a síť.'
  ],
  'txid_is_incoming': [
    'address',
    'Vložené ID je příchozí platba zákazníka, ne odeslaná vratka. Vložte ID odeslané transakce.'
  ],
  'txid_used': [
    'crypto_conflict',
    'Toto ID transakce je už použité u jiného záznamu.'
  ],
  'unauthenticated': [
    'auth',
    'Volání bez platného přihlášení.'
  ],
  'underage': [
    'age',
    'Zákazník je mladší 18 let — službu mu poskytnout nelze.'
  ],
  'unknown_action': [
    'tech',
    'Neznámá akce funkce (chyba klienta / stará verze appky).'
  ],
  'unknown_asset': [
    'asset',
    'Neznámá mince. Použijte minci z nabídky.'
  ],
  'upgrade_amount_mismatch': [
    'price_changed',
    'Zaplacená částka za přechod na vyšší tarif nesouhlasí s aktuálním doplatkem. Ověřte a rozdíl vyrovnejte.'
  ],
  'validation_unavailable': [
    'unavailable',
    'Ověření (adresy / slevy / dokladů) je dočasně nedostupné. Zkuste znovu.'
  ],
  'voucher_unavailable': [
    'promo',
    'Poukaz nejde ověřit nebo použít.'
  ],
  'withdrawal_expired': [
    'sub_withdraw',
    'Lhůta 14 dní pro odstoupení od smlouvy o předplatném uplynula.'
  ],
  'wrong_network': [
    'address',
    'Platba / adresa je v jiné síti, než požadavek čeká. Ověřte síť mince.'
  ],
  'wrong_status': [
    'wrong_status',
    'Záznam je ve stavu, ve kterém akci nelze provést.'
  ],
  'xpub_type_unsupported': [
    'address',
    'Tento typ rozšířeného klíče (xpub) není podporovaný. Použijte podporovaný typ.'
  ]
};
