// Jedno místo pro text chyby, kterou server vrátil v těle odpovědi ({ success:false, error } / { ok:false, error } /
// { error }) na obrazovkách MIMO sekci Předplatné. Obsluha nikdy nevidí syrový kód:
//   • kód (malá písmena a podtržítka) → česká věta z map předplatného (errText) nebo z obecné mapy GENERAL níže,
//   • neznámý kód → srozumitelná věta „akce se neprovedla…“ s kódem na konci pro správce,
//   • hotová věta ze serveru (edge funkce je vracejí česky) → beze změny; známé anglické hlášky se přeloží.
// Pokrytí hlídá `npm run check:sub-errors` (kódy RPC volaných z obrazovek, které tuto funkci používají).
import { errText, knownErr, humanizeSubError } from '../pages/subscriptions/subscriptionErrors'

/** Kódy mimo předplatné (rezervace, zákazníci, SOS, jízdy, pobočky, sklad, e-shop). */
export const GENERAL = {
  swap_failed: 'Výměnu motorky se nepodařilo provést — nic se nezměnilo. Zkuste to znovu.',
  not_admin: 'Na tuto akci nemáte oprávnění.', admin_only: 'Na tuto akci nemáte oprávnění.', no_permission: 'Na tuto akci nemáte oprávnění.',
  booking_not_found: 'Rezervace se nenašla — obnovte stránku.', user_not_found: 'Zákazník se nenašel — obnovte stránku.',
  moto_not_found: 'Motorka se nenašla — obnovte stránku.', branch_not_found: 'Pobočka se nenašla — obnovte stránku.',
  ride_not_found: 'Jízda se nenašla — mezitím byla nejspíš uzavřena nebo smazána.', already_finished: 'Jízda je už uzavřená.',
  bad_status: 'Dokončenou ani zrušenou výpůjčku nelze upravit.', bad_customer: 'Neplatný zákazník.',
  not_cancellable: 'Rezervaci v tomto stavu nejde stornovat.', already_cancelled: 'Rezervace je už stornovaná.',
  email_exists: 'Zákazník s tímto e-mailem už existuje.', email_required: 'Vyplňte e-mail.', invalid_email: 'E-mail nemá platný tvar.',
  no_inventory_item: 'Položka není v centrálním skladu — nejdřív ji založte ve Skladu.', no_supplier: 'U skladové položky chybí dodavatel — doplňte ho ve Skladu.',
  insufficient_stock: 'Na skladě není dost kusů.', out_of_stock: 'Na skladě není dost kusů.',
  already_paid: 'Je už zaplaceno — není co platit.', not_web_booking: 'Platba QR / převodem funguje jen pro webové rezervace.',
  no_surcharge_pending: 'Rezervace nemá evidovaný doplatek k úhradě.', no_stripe_payment: 'K objednávce není platba kartou, ze které by šla vratka udělat.',
  bad_request: 'Server požadavek nepřijal — zkontrolujte zadané údaje.', missing_params: 'Chybí povinné údaje — doplňte je a zkuste to znovu.',
  invalid_dates: 'Neplatný termín — zkontrolujte datum od / do.', conflict: 'Termín koliduje s jinou rezervací nebo uzavírkou.',
  km_required: 'Je potřeba zadat aktuální stav tachometru.', invalid_km: 'Neplatný stav tachometru — zadejte celé číslo.',
  bulk_move_failed: 'Hromadný přesun motorek se nepodařil — nepřesunula se žádná. Zkuste to znovu.',
  bad_qty: 'Neplatný počet kusů — zadejte kladné celé číslo.', insufficient_source: 'Na zdrojové pobočce není tolik kusů, kolik chcete přesunout.',
  bad_input: 'Server údaje nepřijal — zkontrolujte vyplněná pole.',
  different_customer: 'Rezervace nepatří stejnému zákazníkovi — předání motorky mezi nimi provést nejde.',
  next_not_paid: 'Navazující rezervace není zaplacená — předání motorky půjde až po úhradě.',
  code_generation_failed: 'Kód se nepodařilo vygenerovat — zkuste to znovu.',
  bad_category: 'Neplatná kategorie.', not_categorised: 'Pohyb není zařazený jako jiná platba.', failed: 'Akce se nepodařila — zkuste to znovu.',
}

const SLUG = /^[a-z][a-z0-9_]{2,}$/
// Chyba přímo z databáze ({ code: 'P0001' | '42501' | 'PGRST116' | '', message }): platí věta, ne číslo chyby.
const DB_CODE = /^([0-9A-Z]{5}|PGRST\w+|)$/
// Anglické hlášky databáze a sítě → česky (vlastní české věty z RPC projdou beze změny).
const DB_TEXTS = [
  [/permission denied|row-level security|not authorized/i, 'Na tuto akci nemáte oprávnění.'],
  [/duplicate key value/i, 'Takový záznam už existuje.'],
  [/violates foreign key constraint/i, 'Záznam nejde uložit ani smazat — navazují na něj další údaje.'],
  [/violates (not-null|check) constraint|invalid input syntax|invalid input value/i, 'Server údaje nepřijal — zkontrolujte vyplněná pole.'],
  [/jwt expired|invalid jwt|refresh token/i, 'Přihlášení vypršelo — přihlaste se znovu.'],
  [/failed to fetch|networkerror|load failed|network request failed/i, 'Server neodpověděl — zkontrolujte připojení a zkuste to znovu.'],
  [/statement timeout|canceling statement/i, 'Server to nestihl — zkuste to znovu.'],
  [/could not find the (function|table)|does not exist/i, 'Tahle část ještě není v databázi zapnutá.'],
]
export const dbText = (msg) => DB_TEXTS.find(([re]) => re.test(msg))?.[1] || null

/**
 * Text chyby pro obsluhu. `input` = kód, věta, Error nebo tělo odpovědi ({ error, code, params… });
 * `fallback` = věta pro případ, že server neřekl nic; `local` = mapa kódů dané obrazovky (má přednost).
 */
export function staffErr(input, fallback = '', local = null) {
  const body = input && typeof input === 'object' && !(input instanceof Error) ? input : null
  const db = body && body.error == null && typeof body.message === 'string' && body.message && DB_CODE.test(String(body.code ?? ''))
  const raw = body ? (db ? body.message : body.error ?? body.code ?? body.message) : input instanceof Error ? input.message : input
  const code = typeof raw === 'string' ? raw.trim() : raw && typeof raw === 'object' ? String(raw.message || raw.error || '') : raw == null ? '' : String(raw)
  if (!code) return fallback || errText({ code: 'error' })
  if (local && local[code]) return local[code]
  if (!SLUG.test(code)) return dbText(code) || humanizeSubError(code)          // hotová věta (nebo známá doslovná hláška)
  if (!knownErr(code) && GENERAL[code]) return GENERAL[code]
  return errText({ code, data: body || {} })                    // známý kód s fakty, jinak věta pro neznámý kód
}
