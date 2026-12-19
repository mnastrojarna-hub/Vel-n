// ===== _shared/reasons/codes-a.ts — kód odmítnutí → [rodina textu pro zákazníka, text pro obsluhu] (Booking cannot be modified … booking_rejected) =====
export const CODES_A = {
  'Booking cannot be modified': [
    'wrong_status',
    'Rezervaci v tomto stavu nelze upravit (zrušená, dokončená nebo běží a změna se netýká konce). Ověřte stav rezervace.'
  ],
  'Booking not found': [
    'not_found',
    'Rezervace s tímto ID neexistuje nebo nepatří volajícímu. Ověřte ID rezervace.'
  ],
  'Booking overlap — motorka není v termínu dostupná': [
    'overlap',
    'Motorka je v novém termínu obsazená jinou rezervací. Nabídněte jiný termín nebo motorku.'
  ],
  'Email je povinný': [
    'email',
    'Chybí e-mail zákazníka. Doplňte ho a akci zopakujte.'
  ],
  'Incident je uzavřen — náhradní motorku vyřídí operátor MotoGo24.': [
    'staff_only',
    'SOS incident je už uzavřený, náhradní motorku nejde objednat z appky. Vyřiďte ji ručně ve Velínu.'
  ],
  'Incident not found': [
    'not_found',
    'SOS incident nenalezen nebo nepatří zákazníkovi. Ověřte ID incidentu.'
  ],
  'Lze uplatnit nejvýše jednu procentní slevu': [
    'promo',
    'Na rezervaci už je jedna procentní sleva; druhou nelze přidat. Ponechte výhodnější.'
  ],
  'Motorcycle not available': [
    'overlap',
    'Motorka není ve zvoleném termínu volná. Nabídněte jiný termín nebo motorku.'
  ],
  'Motorka nenalezena': [
    'not_found',
    'Motorka s tímto ID neexistuje nebo není aktivní. Ověřte výběr motorky.'
  ],
  'Motorka není vybrána': [
    'dates',
    'V požadavku chybí motorka. Zopakujte s vybranou motorkou.'
  ],
  'Nemáte oprávnění': [
    'forbidden',
    'Volající nemá na akci právo (není vlastník ani obsluha). Ověřte, pod jakým účtem akce běží.'
  ],
  'Neplatný termín rezervace': [
    'dates',
    'Začátek / konec rezervace není platný (konec před začátkem, minulost). Opravte termín.'
  ],
  'New end date must be after current end date': [
    'dates',
    'Prodloužení musí končit později než dosavadní konec. Opravte nový konec.'
  ],
  'No booking found for user': [
    'not_found',
    'Zákazník nemá rezervaci, které by se akce týkala. Ověřte zákazníka a rezervaci.'
  ],
  'Rezervace je již stornována': [
    'wrong_status',
    'Rezervace je už zrušená, akci na ní provést nelze. Případně ji nejdřív obnovte.'
  ],
  'Rezervace nenalezena': [
    'not_found',
    'Rezervace neexistuje nebo k ní volající nemá přístup. Ověřte ID.'
  ],
  'SUBAPPLY': [
    'sub_change_rpc',
    'Předplatné se na rezervaci nepodařilo uplatnit (výjimka SUBAPPLY; kód důvodu je za dvojtečkou). Podle důvodu upravte rezervaci nebo předplatné.'
  ],
  'SUBREJECT': [
    'sub_change_rpc',
    'Server odmítl rezervaci z předplatného (výjimka SUBREJECT; kód důvodu je za dvojtečkou). Řiďte se důvodem.'
  ],
  'Vybraná motorka není do konce pronájmu volná — vyberte prosím jinou.': [
    'overlap',
    'Náhradní / nová motorka není volná do konce pronájmu. Vyberte jinou motorku.'
  ],
  'active_bookings': [
    'sub_active_bookings',
    'Předplatné má nedokončené rezervace; dokud nejsou zrušené nebo dokončené, akce nejde. Vyřešte rezervace předplatitele.'
  ],
  'active_moto_locked': [
    'locked_active',
    'Výpůjčka běží, motorku jde změnit jen „Výměnou motorky“. Použijte výměnu.'
  ],
  'active_pickup_locked': [
    'locked_active',
    'Výpůjčka běží, způsob a místo vyzvednutí už změnit nelze.'
  ],
  'active_pickup_time_locked': [
    'locked_active',
    'Výpůjčka běží, čas vyzvednutí už změnit nelze.'
  ],
  'active_start_locked': [
    'locked_active',
    'Výpůjčka běží, začátek už změnit nelze; měnit jde jen konec.'
  ],
  'active_subscription': [
    'sub_exists',
    'Zákazník už má aktivní předplatné; druhé nejde založit. Změnu tarifu udělejte ve správě předplatného.'
  ],
  'address_changed': [
    'price_changed',
    'Adresa peněženky se od vystavení požadavku změnila. Zákazník si musí vyžádat nový platební požadavek.'
  ],
  'address_mismatch': [
    'address',
    'Adresa pro vratku nesouhlasí s adresou uloženou u požadavku. Ověřte adresu se zákazníkem a zadejte ji znovu.'
  ],
  'address_required': [
    'address',
    'Chybí adresa peněženky (pro vratku / nastavení). Doplňte ji.'
  ],
  'admin_only': [
    'staff_only',
    'Akce je jen pro obsluhu (admin). Přihlaste se účtem s právy.'
  ],
  'already_annual': [
    'sub_billing',
    'Předplatné už má roční úhradu; přechod na roční nejde podruhé.'
  ],
  'already_linked': [
    'no_change',
    'Záznamy jsou už propojené, není co měnit.'
  ],
  'already_monthly': [
    'sub_billing',
    'Předplatné už má měsíční úhradu.'
  ],
  'already_paid': [
    'already_paid',
    'Platba / objednávka je už uhrazená; druhou platbu nezakládejte. Pokud zákazník zaplatil dvakrát, vraťte duplicitu.'
  ],
  'already_rejected': [
    'wrong_status',
    'Žádost už byla zamítnuta, znovu ji zamítnout nelze.'
  ],
  'already_split': [
    'wrong_status',
    'Motorka u této rezervace už byla vyměněna (existuje navazující část). Další změnu dělejte na navazující rezervaci.'
  ],
  'already_started': [
    'sub_withdraw',
    'Předplatné už začalo / z něj proběhla výpůjčka, odstoupení v této podobě nejde. Použijte ukončení dle podmínek.'
  ],
  'already_subscribed': [
    'sub_exists',
    'Zákazník už předplatné má. Druhé nelze koupit.'
  ],
  'amount_changed': [
    'price_changed',
    'Částka k úhradě se od vystavení změnila. Vystavte zákazníkovi novou platbu.'
  ],
  'amount_too_low': [
    'below_min',
    'Částka je pod minimem způsobu platby (u krypta pod minimem mince). Zvolte jiný způsob platby.'
  ],
  'apply_exception': [
    'internal',
    'Zápis zaplacené změny skončil výjimkou; platba proběhla, změna ne. Zkontrolujte debug_log a změnu dokončete ručně, nebo vraťte platbu.'
  ],
  'apply_failed': [
    'tech',
    'Změnu se nepodařilo uložit (RPC vrátilo chybu). Zopakujte; při opakování viz debug_log.'
  ],
  'asset_disabled': [
    'asset',
    'Mince je ve Velínu vypnutá. Zapněte ji (Finance → Krypto), nebo zákazník zvolí jinou.'
  ],
  'asset_mismatch': [
    'asset',
    'Mince v požadavku nesouhlasí s mincí platby / peněženky. Ověřte, co zákazník poslal.'
  ],
  'auth_required': [
    'auth',
    'Volání bez přihlášení. Zákazník se musí přihlásit.'
  ],
  'bad date': [
    'dates',
    'Datum není ve formátu RRRR-MM-DD. Opravte vstup.'
  ],
  'bad_address': [
    'address',
    'Adresa peněženky neprošla kontrolou formátu / kontrolního součtu pro danou síť. Ověřte adresu.'
  ],
  'bad_asset': [
    'asset',
    'Neznámá nebo nepodporovaná mince. Použijte minci z nabídky.'
  ],
  'bad_category': [
    'tech',
    'Neznámá kategorie „jiné platby“ u bankovního pohybu. Vyberte kategorii z nabídky ve Finance → Banka.'
  ],
  'bad_checksum': [
    'address',
    'Adresa má chybný kontrolní součet (překlep). Zadejte ji znovu.'
  ],
  'bad_format': [
    'address',
    'Hodnota nemá očekávaný formát (adresa / klíč / ID transakce). Zkontrolujte, co bylo vloženo.'
  ],
  'bad_input': [
    'tech',
    'Požadavek má neplatné nebo chybějící parametry. Zkontrolujte vstup volání.'
  ],
  'bad_key': [
    'address',
    'Veřejný klíč peněženky není platný. Majitel ho musí zadat znovu ve Velínu.'
  ],
  'bad_mode': [
    'tech',
    'Neplatný režim peněženky (očekává se adresa / xpub). Opravte nastavení mince.'
  ],
  'bad_params': [
    'tech',
    'Neplatné parametry volání. Zkontrolujte vstup.'
  ],
  'bad_status': [
    'wrong_status',
    'Záznam je ve stavu, ve kterém akci nelze provést. Ověřte stav (požadavek / vratka).'
  ],
  'bad_target': [
    'internal',
    'Krypto požadavek má neznámý druh cíle; platba čeká na ruční posouzení ve Finance → Krypto.'
  ],
  'bad_txid': [
    'address',
    'ID transakce nemá platný formát pro danou síť. Zkontrolujte ho v průzkumníku.'
  ],
  'bad_xpub': [
    'address',
    'Rozšířený veřejný klíč (xpub) není platný. Majitel ho musí zadat znovu.'
  ],
  'bank_account_required': [
    'bank_account',
    'Vratku nejde poslat bez čísla účtu zákazníka. Vyžádejte si ho a doplňte.'
  ],
  'below_minimum': [
    'below_min',
    'Doplatek je pod minimem platby kartou (15 Kč). Server ho dorovná / odpustí dle pravidel; jinak zvolte jiný způsob.'
  ],
  'blocked': [
    'blocked',
    'Účet zákazníka je zablokovaný. Odblokování jen po rozhodnutí obsluhy.'
  ],
  'booking_read_failed': [
    'unavailable',
    'Rezervaci se nepodařilo načíst z databáze. Zkuste znovu; při opakování ověřte stav databáze.'
  ],
  'booking_rejected': [
    'wrong_status',
    'Rezervaci se po platbě nepodařilo potvrdit; platba čeká na vratku nebo ruční potvrzení. Viz debug_log.'
  ]
};
