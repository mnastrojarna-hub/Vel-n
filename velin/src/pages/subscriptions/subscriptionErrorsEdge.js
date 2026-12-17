// Kódy, které vrací jen edge funkce předplatného (subscription-checkout, subscription-cron, sdílené moduly) a dva kódy
// SQL mimo běžné RPC — česká věta pro obsluhu: co se nestalo, proč a co s tím. Úplnost hlídá
// velin/scripts/check-sub-error-coverage.mjs (každý kód ze serveru musí mít text tady nebo v sousedních mapách).
const STRIPE_RETRY = ' Systém to zkusí sám znovu při dalším běhu; když to potrvá, zkontrolujte předplatné u platební brány (Stripe).'
export const ERR_EDGE = {
  auth_required: 'Akce se neprovedla — přihlášení vypršelo. Přihlaste se znovu a zopakujte ji.',
  method_not_allowed: 'Akce se neprovedla — server ji v této podobě nepřijímá. Obnovte stránku a zkuste to znovu.',
  invalid_json: 'Akce se neprovedla — server dostal nečitelná data. Obnovte stránku a zkuste to znovu.',
  unknown_action: 'Akce se neprovedla — server ji zatím neumí (čeká na nasazení aktualizace). Zkuste to později.',
  consents_required: 'Předplatné nejde objednat bez souhlasu se smlouvou a obchodními podmínkami — zákazník je musí odsouhlasit sám (web / appka).',
  stripe_customer_failed: 'Platbu kartou se nepodařilo připravit — platební brána nezaložila zákazníka. Zkuste to za chvíli znovu, nebo zvolte jiný způsob úhrady.',
  order_not_found: 'Objednávka předplatného se nenašla — nejspíš vypršela. Založte ji znovu.',
  contract_failed: 'Smlouvu o předplatném se nepodařilo vystavit, proto potvrzovací e-mail neodešel. Systém to zkusí znovu; když to potrvá, zkontrolujte šablonu smlouvy (Dokumenty → Smluvní texty).',
  no_recipient: 'E-mail se neodeslal — zákazník nemá v profilu e-mailovou adresu. Doplňte ji a e-mail pošlete znovu.',
  no_fallback_: 'E-mail se neodeslal — chybí jeho šablona. Zkontrolujte Dokumenty → E-mailové šablony (Předplatné).',
  stripe_stop: 'Pravidelnou platbu kartou se nepodařilo u platební brány zastavit.' + STRIPE_RETRY,
  stripe_defer: 'Termín další platby kartou se nepodařilo u platební brány posunout.' + STRIPE_RETRY,
  stripe_reprice: 'Novou cenu se nepodařilo propsat k pravidelné platbě kartou.' + STRIPE_RETRY,
  stripe_renewal_charge: 'Platbu za obnovení se nepodařilo z karty strhnout.' + STRIPE_RETRY,
  // SQL: pojistka sloupců předplatného a „předplatné se nepoužilo“
  subscription_forbidden: 'Údaje předplatného u rezervace nejde měnit přímo — zapisuje je jen server. Použijte „Upravit výpůjčku z předplatného“ nebo akce v sekci Předplatné.',
  no_subscription: 'Předplatné se nepoužilo — zákazník nemá aktivní předplatné. Rezervace zůstává za běžnou cenu.',
  // slevové kódy a dárkové poukazy při koupi předplatného (20261218a–c)
  code_invalid: 'Kód neexistuje nebo už neplatí — zkontrolujte, jestli je zadaný správně.',
  code_expired: 'Platnost kódu vypršela.', code_not_yet_valid: 'Kód ještě neplatí.', code_exhausted: 'Kód už byl vyčerpán (limit použití).',
  voucher_used: 'Dárkový poukaz už byl uplatněn.',
  slevomat_not_allowed: 'Kódy a poukazy ze Slevomatu se na předplatné uplatnit nedají — platí jen na půjčení motorky.',
  min_order: 'Kód jde uplatnit až od vyšší částky, než je cena předplatného.',
  multiple_percent: 'Procentuální slevy nejde sčítat — uplatnit jde jen jeden kód s procentuální slevou.',
  discount_unsupported: 'Slevový kód se nepoužil — server slevy u předplatného zatím neumí (čeká na nasazení aktualizace databáze). Založte předplatné bez kódu.',
  not_free: 'Předplatné se neaktivovalo zdarma — sleva nepokrývá celou cenu, zbytek je potřeba zaplatit.',
  // zrušení nezaplacené objednávky zákazníkem (20261218d)
  no_pending: 'Zákazník nemá žádnou nezaplacenou objednávku předplatného — mezitím byla zaplacena nebo zrušena.',
  already_paid: 'Objednávka je už zaplacená — zrušit ji nejde.',
  bank_not_allowed: 'Platba QR kódem / převodem není pro tento kanál zapnutá (aplikace: přepínače bank_payments_app a lhůta ve Finance → Banka).',
  cancel_unsupported: 'Objednávka se nezrušila — server zrušení zákazníkem zatím neumí (čeká na nasazení aktualizace databáze). Zrušte ji tlačítkem „Zrušit“ v detailu předplatného.',
}
