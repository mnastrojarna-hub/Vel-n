// ===== _shared/reasons/codes-e.ts — kód odmítnutí → [rodina textu pro zákazníka, text pro obsluhu] =====
// Slevové kódy a dárkové poukazy při koupi předplatného + zrušení nezaplacené koupě zákazníkem (2026-12-17).
export const CODES_E = {
  'bank_not_allowed': [
    'unavailable',
    'Platba QR kódem / převodem není pro tento kanál zapnutá (appka: přepínač bank_payments_app[_ios] a jednotná lhůta ve Velínu → Finance → Banka; bez SQL 20261219 appka převod nemá). Zákazník zvolí jiný způsob platby.'
  ],
  'cancel_unsupported': [
    'unavailable',
    'Zákazník chtěl zrušit nezaplacenou koupi předplatného, ale databáze to ještě neumí (SQL 20261218d není nasazené). Koupi zrušte ve Velínu → Předplatné → Zrušit.'
  ],
  'code_exhausted': [
    'promo_used',
    'Slevový kód už vyčerpal povolený počet použití (promo_codes.max_uses).'
  ],
  'code_expired': [
    'promo_expired',
    'Platnost slevového kódu skončila (promo_codes.valid_to).'
  ],
  'code_invalid': [
    'promo_invalid',
    'Kód neexistuje nebo není aktivní (ani slevový kód, ani dárkový poukaz).'
  ],
  'code_not_yet_valid': [
    'promo_expired',
    'Slevový kód ještě neplatí (promo_codes.valid_from je v budoucnu).'
  ],
  'discount_unsupported': [
    'promo_later',
    'Klient poslal slevový kód ke koupi předplatného, ale databáze slevy na předplatné ještě neumí (SQL 20261218a–e není nasazené). Koupě nevznikla, kód se nepoužil.'
  ],
  'min_order': [
    'promo',
    'Kód platí až od vyšší částky objednávky, než je cena předplatného.'
  ],
  'multiple_percent': [
    'promo_combo',
    'Zákazník zadal dva procentní kódy; uplatnit jde jen jeden. Ponechte výhodnější.'
  ],
  'no_pending': [
    'sub_pending_none',
    'Zákazník nemá nezaplacenou koupi předplatného, kterou by šlo zrušit (už je zrušená, vypršela, nebo patří jinému účtu).'
  ],
  'not_free': [
    'price_changed',
    'Koupi nejde aktivovat bez platby — sleva nepokrývá celou první platbu, nebo nejde o roční platbu.'
  ],
  'slevomat_not_allowed': [
    'promo_slevomat',
    'Kód nebo poukaz pochází ze Slevomatu — na předplatné se podle rozhodnutí majitele neuplatňuje.'
  ],
  'voucher_used': [
    'promo_used',
    'Dárkový poukaz je už uplatněný nebo prošlý (vouchers.status).'
  ],
  // Vrácení peněz za objednávku e-shopu kartou (process-refund/order-refund.ts, 2026-12-29) — volá jen obsluha
  'already_refunded': [
    'refund_none',
    'Peníze za objednávku už jsou vrácené.'
  ],
  'earlier_refund_found': [
    'refund_staff',
    'Část peněz už někdo vrátil dřív ve Stripe — doplnil se k ní dobropis, nic dalšího se neposlalo.'
  ],
  'bundled_payment': [
    'refund_staff',
    'Zboží bylo zaplacené jednou platbou společně s rezervací — vraťte peníze převodem na účet.'
  ],
  'subscription_order': [
    'refund_staff',
    'Tohle je platba předplatného — vrací se v sekci Předplatné.'
  ]
};
