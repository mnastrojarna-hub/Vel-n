// Chybové kódy serveru (RPC předplatného — P12c, sql-navrhy p03–p12c) → česká věta pro obsluhu.
// Syrový kód se obsluze nikdy neukáže sám: neznámý kód dostane obecnou větu a kód jen v závorce pro dohledání.
import { fmtDate, fmtKc } from './subscriptionFmt'
import { ERR_BOOKING } from './subscriptionErrorsBooking'
import { ERR_EDGE } from './subscriptionErrorsEdge'

const NO_CARD = 'Předplatné nemá kartu u platební brány — kartu zadává zákazník sám (web / appka).'
const ERR = {
  forbidden: 'Nedostatečná oprávnění.', not_authorized: 'Nedostatečná oprávnění.', not_owner: 'Rezervace nepatří tomuto zákazníkovi.',
  not_found: 'Záznam se nenašel — mezitím byl nejspíš smazán nebo změněn. Obnovte stránku.', wrong_status: 'V tomto stavu akci nelze provést — obnovte stránku a zkontrolujte aktuální stav.', unauthenticated: 'Přihlášení vypršelo — přihlaste se znovu.',
  no_card_subscription: NO_CARD, stripe_subscription_missing: NO_CARD,
  no_stripe_customer: 'Zákazník zatím nemá u platební brány uloženou kartu — zadá ji sám (web / appka).',
  payment_required: 'Změna (i výměna motorky) vyžaduje nejdřív zaplacený doplatek — není uložená; zákazník ho zaplatí v úpravě rezervace (web / appka), teprve pak se provede.',
  internal_error: 'Na serveru nastala chyba — zkuste to za chvíli znovu.', server_error: 'Na serveru nastala chyba — zkuste to za chvíli znovu.',
  subscription_unavailable: 'Předplatné není na serveru dostupné.', invalid_input: 'Neplatné údaje — zkontrolujte vyplněná pole.', missing_inputs: 'Chybí povinné údaje — doplňte je a zkuste to znovu.',
  plan_unavailable: 'Tarif není k dispozici.', plan_gone: 'Tarif už není v nabídce.', not_upgrade: 'Vybraný tarif není vyšší než současný.',
  note_required: 'Poznámka (důvod) je povinná.', confirm_required: 'Akce se dotkne budoucích výpůjček — je potřeba ji výslovně potvrdit.',
  blocked: 'Zákazník je zablokovaný.', dob_required: 'Zákazník nemá vyplněné datum narození.', underage: 'Zákazníkovi není 18 let.',
  monthly_card_only: 'Měsíční platba jde jen kartou.', sales_closed: 'Prodej předplatného je vypnutý (Web a přepínače → Přepínače funkcí).',
  already_subscribed: 'Zákazník už má živé předplatné.', other_subscription: 'Zákazník má mezitím jiné živé předplatné.', sold_out: 'Tarif je vyprodaný (strop počtu).',
  no_debt: 'Není co doplatit.', nothing_to_pay: 'Není co platit — zákazník nemá otevřenou platbu ani dluh.', use_card: 'Tuto platbu jde provést jen kartou.',
  sub_payment_overdue: 'Předplatné má neuhrazenou platbu.', not_subscription: 'Rezervace není z předplatného.',
  sub_none: 'Zákazník nemá aktivní předplatné.', sub_pending: 'Předplatné čeká na zaplacení.', sub_ended: 'Předplatné už není aktivní.', sub_not_active: 'Předplatné teď není aktivní (čeká na platbu, je pozastavené nebo ukončené) — z předplatného čerpat nejde.',
  sub_not_started: 'Čerpání ještě nezačalo', sub_outside_validity: 'Termín přesahuje platnost předplatného',
  sub_moto_unavailable: 'Motorka není v termínu volná.', sub_license: 'Zákazník nemá potřebné řidičské oprávnění',
  license_insufficient: 'Zákazník nemá potřebné řidičské oprávnění.', sub_branch: 'Pobočka motorky není v tarifu.',
  sub_too_long: 'Výpůjčka je delší, než tarif dovoluje', sub_max_future: 'Zákazník už má maximální počet nadcházejících rezervací z předplatného najednou.',
  sub_pause: 'Nedodržená pauza mezi výpůjčkami', sub_pause_between: 'Nedodržená pauza mezi výpůjčkami', invalid_range: 'Neplatný termín.',
  ...ERR_BOOKING, ...ERR_EDGE,
  network: 'Spojení selhalo — zkuste to znovu.', missing: 'Tato akce bude dostupná po nasazení aktualizace databáze předplatného.',
  not_annual: 'Předplatné se neplatí ročně.', not_monthly: 'Předplatné se neplatí měsíčně — splátku zapsat nejde.',
  already_monthly: 'Další období už je nastavené na měsíční platbu kartou.', already_annual: 'Další období už je nastavené na roční platbu.',
  already: 'Už je to tak nastavené.', already_started: 'Čerpání už začalo.', early_start_blocked: 'Okamžité čerpání teď zapnout nejde.',
  auto_renew_off: 'Automatické obnovení je vypnuté — obnovení zaplatit nejde.', withdrawn: 'Zákazník od smlouvy odstoupil.',
  cancelled_by_staff: 'Předplatné ukončila / pozastavila obsluha.', withdrawal_expired: 'Lhůta pro odstoupení už uplynula.',
  sub_not_revived: 'Ukončené předplatné touto platbou obnovit nejde', apply_failed: 'Platbu se nepodařilo zpracovat — zkuste to znovu.',
  amount_too_low: 'Částka nestačí ani na jednu splátku.', already_rejected: 'Tato platba už byla dříve odmítnuta a zařazena k vrácení.',
  duplicate: 'Tato platba už je zapsaná (dvojí platba).', renewal_already_paid: 'Obnovení je už zaplacené.',
  sub_two_steps: 'Změnu termínu a místa proveďte ve dvou krocích.', sub_no_payment_needed: 'U výpůjčky z předplatného se nic nedoplácí.',
  not_active: 'Předplatné není aktivní.', not_pending: 'Předplatné nečeká na první platbu.',
  amount_required: 'Zadejte částku.', paid_mismatch: 'Částka nesouhlasí s tím, co má být zaplaceno.', amount_mismatch: 'Částka nesouhlasí s tím, co má být zaplaceno.',
  debt_not_found: 'Pohledávka nenalezena nebo už není otevřená.', invalid_method: 'Neplatný způsob úhrady.', invalid_what: 'Neplatný druh platby.',
  nothing_to_resend: 'Není co poslat (např. žádná otevřená platba).', no_contract: 'Smlouva ještě nebyla vystavena.',
  rate_limited: 'Stejný e-mail byl odeslán před chvílí — zkuste to později.',
  overlap: 'Zákazník má v termínu jinou rezervaci.', customer_overlap: 'Zákazník má v termínu jinou rezervaci.',
  booking_rejected: 'Rezervaci nejde založit', delivery_payment_required: 'Rezervace má placené přistavení',
  bank_account_required: 'Pro vratku převodem je potřeba číslo účtu zákazníka.', crypto_refund_not_found: 'Krypto vratka nenalezena.',
  already_linked: 'Tato krypto vratka už patří k jiné vratce předplatného.',
  active_bookings: 'Zákazník má aktivní nebo čekající rezervace — nejdřív je stornujte.',
  active_subscription: 'Zákazník má běžící předplatné, otevřenou pohledávku nebo nevyplacenou vratku z předplatného — nejdřív to vyřešte v sekci Předplatné (ukončit předplatné, uhradit / odepsat pohledávku, vyřídit vratku).',
  upgrade_amount_mismatch: 'Doplatek za vyšší tarif nesouhlasí s vypočtenou částkou.',
  not_in_conflict: 'Výpůjčka není v kolizi s pravidly předplatného.', cancel_failed: 'Výpůjčku se nepodařilo zrušit — zkuste to znovu.',
  error: 'Akce se neprovedla a nic se nezměnilo — zkuste to znovu',
}

const NOT_APPLICABLE = { gear_only: 'jde o výpůjčku jen výbavy', sos_replacement: 'jde o náhradní motorku (SOS)', test_booking: 'jde o testovací rezervaci' }
const BOOKING_STATUS = { pending: 'čeká na platbu', reserved: 'rezervovaná', active: 'probíhá', completed: 'dokončená', cancelled: 'zrušená' }
const PAY_STATUS = { unpaid: 'nezaplacená', paid: 'zaplacená', refunded: 'vrácená', partial_refund: 'částečně vrácená' }
/** Věty, které už Velín přeložil (lib/subErrorFetch.js) — errText je vrací beze změny. */
const HUMANIZED = new Set()
export const markHumanized = (text) => { HUMANIZED.add(text); return text }
/** Doslovné hlášky serveru, které nejsou kódem (výjimky a anglické texty starších funkcí). */
export const RAW_TEXT = {
  'bad date': 'Neplatné datum — zadejte ho znovu.',
  'Booking not found': 'Rezervace se nenašla — obnovte stránku.', 'Booking cannot be modified': 'Rezervaci v tomto stavu nejde upravit.',
  'New end date must be after current end date': 'Nový konec musí být později než dosavadní konec výpůjčky.',
  'Motorcycle not available': 'Motorka není v termínu volná — vyberte jiný termín nebo jinou motorku.',
  'Incident not found': 'SOS incident se nenašel — obnovte stránku.', 'No booking found for user': 'Zákazník nemá rezervaci, ke které by šla náhradní motorka přiřadit.',
}

/** Neznámá chyba: co se nestalo a co dělat; původní zpráva serveru jen na konci pro dohledání. */
const UNKNOWN = (code) => `Akce se neprovedla a nic se nezměnilo — server ji odmítl z důvodu, který Velín nezná. Zkuste to znovu; když to potrvá, předejte správci tuto zprávu: „${String(code).slice(0, 140)}“`
/** Je `code` známý kód odmítnutí (má vlastní českou větu)? */
export const knownErr = (code) => Object.prototype.hasOwnProperty.call(ERR, String(code || ''))
/**
 * Chyba databáze / serveru jako text (např. z přímého zápisu rezervace): obsahuje-li známý kód odmítnutí
 * předplatného (pojistka sloupců, „jen přes RPC“…), vrátí jeho českou větu; jinak text beze změny.
 */
export function humanizeSubError(message) {
  const text = String(message || '')
  if (!text) return message
  if (HUMANIZED.has(text)) return message
  if (RAW_TEXT[text.trim()]) return RAW_TEXT[text.trim()]
  if (knownErr(text.trim())) return errText({ code: text.trim() })
  const m = text.match(/\b(subscription_[a-z_]+|sub_[a-z_]+|self_service_no_delivery)\b/)
  return m && knownErr(m[1]) ? errText({ code: m[1] }) : message
}

/** Proč ukončené předplatné nejde pozdní platbou obnovit (`data.code` u `sub_not_revived`, _sub_revive_block). */
export const REVIVE_BLOCK = {
  blocked: 'zákazník je zablokovaný', withdrawn: 'zákazník od smlouvy odstoupil', cancelled_by_staff: 'předplatné ukončila nebo pozastavila obsluha',
  auto_renew_off: 'zákazník si sám vypnul obnovení', other_subscription: 'zákazník už má jiné živé předplatné',
  plan_gone: 'tarif už není v nabídce', sales_closed: 'prodej předplatného je vypnutý',
}
/** Pole tarifu / předplatného v odpovědi `invalid_input` (`field`) a v časové ose (`admin_update.fields`). */
export const FIELD = {
  plan_code: 'tarif', name: 'název', monthly_price: 'cena za měsíc', max_rental_days: 'max. délka výpůjčky', pause_days: 'pauza mezi výpůjčkami',
  max_future_bookings: 'nadcházejících rezervací najednou', max_active_count: 'strop počtu předplatných', delivery_km_rate: 'doprava Kč/km',
  delivery_base_fee: 'základ dopravy', staffed_branches: 'pobočky s obsluhou', ends_at: 'platí do', usable_from: 'čerpat od',
  auto_renew: 'automatické obnovení', sort_order: 'pořadí', is_active: 'v nabídce', translations: 'překlady',
}
const FIELD_REASON = {
  required: 'je povinné', not_a_number: 'musí být číslo', not_an_integer: 'musí být celé číslo', not_a_boolean: 'musí být ano / ne',
  not_a_date: 'musí být platné datum', out_of_range: 'je mimo povolený rozsah',
}

/** Kódy pravidel tarifu, která smí obsluha vědomě přebít (dostupnost motorky a stav předplatného ne). */
export const OVERRIDABLE = ['sub_pause', 'sub_pause_between', 'sub_too_long', 'sub_max_future', 'sub_branch', 'sub_not_started', 'sub_outside_validity']
/** Popis přebitého pravidla z odpovědi serveru (řetězec = kód, nebo { code, params }). */
export function ruleLabel(x) {
  if (x && typeof x === 'object') return errText({ code: x.code || x.rule, data: { params: x.params || {} } })
  return errText({ code: String(x) })
}

const SUB_STATUS = { pending: 'čeká na první platbu', active: 'aktivní', suspended: 'pozastavené pro neplacení', defaulted: 'zesplatněné pro neplacení', ended: 'skončilo', cancelled: 'zrušené' }
/** Důvod konce (`subscriptions.cancel_reason`, událost `ended.reason`); volný text obsluhy se vrací tak, jak je. */
const END_REASON = {
  account_deleted: 'smazaný účet zákazníka', auto_renew_off: 'zákazník vypnul obnovení', pending_expired: 'nezaplaceno včas', cancelled_by_customer: 'nezaplacenou objednávku zrušil zákazník',
  replaced: 'nahrazeno novým předplatným', suspended_by_staff: 'skončilo pozastavené obsluhou', withdrawal: 'odstoupení od smlouvy',
  defaulted: 'zesplatněno — neuhrazeno', payment_overdue: 'neuhrazená platba', renewal_failed: 'obnovení se nepodařilo zaplatit',
  not_renewed: 'neobnoveno', admin: 'ukončila obsluha', admin_end: 'ukončila obsluha', admin_cancel: 'zrušila obsluha',
  card_lost: 'karta odpojena', renewal_paid: 'obnovení zaplaceno',
}
export function endReasonLabel(v) {
  const s = String(v || '').trim()
  if (!s) return ''
  return END_REASON[s] || (/^[a-z0-9_]+$/.test(s) ? 'jiný důvod' : s)
}
/** Krátká řádka pro obsluhu: co bylo s posledním předplatným zákazníka (`params.last` u `sub_none`, _sub_last_info). */
export function lastSubText(last) {
  if (!last || typeof last !== 'object') return ''
  const parts = [`Poslední předplatné${last.number ? ` ${last.number}` : ''}${last.plan_name ? ` (tarif ${last.plan_name})` : ''}: ${SUB_STATUS[last.status] || 'v jiném stavu'}${last.ended_at ? ` ${fmtDate(last.ended_at)}` : ''}${endReasonLabel(last.cancel_reason) ? ` — ${endReasonLabel(last.cancel_reason)}` : ''}`]
  if (last.debt && Number(last.debt.amount) > 0) parts.push(`má otevřený dluh ${fmtKc(last.debt.amount)}${last.debt.purpose === 'accelerated' ? ' (zesplatněný zbytek období)' : ' (dlužné splátky)'} — obnovit půjde až po úhradě`)
  const orders = Array.isArray(last.open_orders) ? last.open_orders : []
  if (orders.length) parts.push(`čeká na zaplacení výzva ${orders.map(o => `${o.order_number || ''} ${fmtKc(o.amount)}`.trim()).join(', ')}`)
  if (last.revive && last.revive.amount != null) parts.push(`lze obnovit zaplacením ${fmtKc(last.revive.amount)}`)
  if (last.not_revived) parts.push(`pozdní platba ${fmtKc(last.not_revived.refund_amount)} předplatné neobnovila (${REVIVE_BLOCK[last.not_revived.code] || 'předplatné je ukončené'}) a vrací se zákazníkovi`)
  return parts.join('; ') + '.'
}

/** Server nic nezapsal (`saved:false` — vše se vrátilo zpět)? */
export const notSaved = (r) => r?.data?.saved === false

/** Totéž pro NAČTENÍ dat: neznámá chyba nesmí tvrdit „akce se neprovedla“ (nic se nedělalo) → null = obecná věta. */
export const loadErrText = (r) => (r?.missing || r?.lost || ERR[r?.code] || RAW_TEXT[r?.code] ? errText(r) : { message: String(r?.code || '') })

/** Text chyby z odpovědi API ({code, data}) včetně parametrů pravidel. */
export function errText(r) {
  let code = r?.missing ? 'missing' : r?.lost ? 'network' : (r?.code || r?.error || 'error')
  if (HUMANIZED.has(code)) return code
  if (RAW_TEXT[code]) return RAW_TEXT[code]
  if (/^no_fallback_/.test(String(code))) code = 'no_fallback_'
  const d = r?.data || {}
  const p = d.params || r?.params || {}
  // neznámý kód / hláška databáze: česká věta + původní text v závorce (ať jde dohledat)
  let t = ERR[code] || (/forbidden|permission denied|not allowed/i.test(code) ? ERR.forbidden
    : /violates|constraint|invalid input|null value|out of range|^2[23][0-9A-Z]{3}$/i.test(code) ? `Server hodnoty nepřijal — zkontrolujte zadané údaje (${String(code).slice(0, 140)})`
      : UNKNOWN(code))
  // fakta ze serveru (b7: plan_name, limit_days, pause_days, max_future, usable_from, valid_until, overdue_since, debt_open)
  const tarif = p.plan_name || p.plan ? ` (tarif ${p.plan_name || p.plan})` : ''
  const from = p.date || p.usable_from, until = p.ends_at || p.valid_until, maxDays = p.max_days ?? p.limit_days
  if (code === 'sub_not_started') t += from ? `${tarif} — čerpat lze od ${fmtDate(from)}.` : tarif
  else if (code === 'sub_outside_validity') t += until ? `${tarif} — předplatné platí do ${fmtDate(until)}; vyberte dřívější termín, nebo ať zákazník předplatné obnoví.` : tarif
  else if (code === 'sub_too_long') t += maxDays ? ` — tarif${p.plan_name ? ` ${p.plan_name}` : ''} kryje nejvýš ${maxDays} dní na výpůjčku${p.days ? `, termín má ${p.days}` : ''}${p.extra_days ? `; ${p.extra_days} dní navíc lze doplatit běžnou cenou (${fmtKc(p.extra_price)})` : ''}.` : tarif
  else if (code === 'sub_pause' || code === 'sub_pause_between') t += p.pause_days != null || p.date ? ` — tarif${p.plan_name ? ` ${p.plan_name}` : ''} vyžaduje mezi výpůjčkami pauzu ${p.pause_days ?? '?'} dní${p.date ? `, další může začít nejdřív ${fmtDate(p.date)}` : ''}.` : tarif
  else if (code === 'sub_max_future') t += (p.max ?? p.max_future) != null ? ` Tarif${p.plan_name ? ` ${p.plan_name}` : ''} dovoluje nejvýš ${p.max ?? p.max_future} najednou — další půjde po vyzvednutí nebo zrušení některé z nich.` : ''
  else if (code === 'sub_branch') t = tarif ? `Motorka je na obslužné pobočce, kterou tarif ${p.plan_name || p.plan} nezahrnuje — vyberte motorku ze samoobslužné pobočky, nebo ať zákazník přejde na vyšší tarif.` : t
  else if (code === 'sub_payment_overdue') t = `Předplatné${p.plan_name ? ` (tarif ${p.plan_name})` : ''} má neuhrazenou platbu${p.overdue_since ? ` od ${fmtDate(p.overdue_since)}` : ''}${Number(p.debt_open) > 0 ? ` — dluh ${fmtKc(p.debt_open)}` : ''}. Rezervovat z předplatného půjde po úhradě${p.paid_until ? ` (zaplaceno do ${fmtDate(p.paid_until)})` : ''}.`
  else if (code === 'sub_moto_unavailable' && (p.motorcycle || p.from)) t = `Motorka${p.motorcycle ? ` ${p.motorcycle}` : ''} není v termínu${p.from ? ` ${fmtDate(p.from)} – ${fmtDate(p.to)}` : ''} volná — vyberte jinou motorku nebo jiný termín.`
  else if (code === 'active_start_locked' && p.start) t += ` Výpůjčka běží od ${fmtDate(p.start)} — změnit jde jen konec.`
  else if (code === 'swap_date_out_of_range' && p.min) t += ` Povolený rozsah: ${fmtDate(p.min)} – ${fmtDate(p.max)}.`
  else if (code === 'not_applicable' && NOT_APPLICABLE[p.reason]) t += ` Důvod: ${NOT_APPLICABLE[p.reason]}.`
  else if (code === 'wrong_status' && (p.status || p.payment_status)) t += ` Rezervace je teď: ${[BOOKING_STATUS[p.status], PAY_STATUS[p.payment_status]].filter(Boolean).join(', ') || 'v jiném stavu'}${BOOKING_STATUS[p.required_status] ? ` — akce jde jen ve stavu „${BOOKING_STATUS[p.required_status]}“` : ''}.`
  else if ((code === 'sub_ended' || code === 'sub_none' || code === 'sub_pending' || code === 'sub_not_active') && p.plan_name) t += ` (tarif ${p.plan_name}${until ? `, platnost do ${fmtDate(until)}` : ''})`
  else if (code === 'sub_license' && p.required) t += ` (${p.required}).`
  else if (code === 'sub_not_revived') t += ` — ${REVIVE_BLOCK[d.code] || 'předplatné je ukončené'}.`
  else if (code === 'booking_rejected') t += d.message ? ` — ${String(d.message).slice(0, 300)}` : ''
  else if (code === 'delivery_payment_required') t += ` (${fmtKc(d.amount)}) — dokud není poplatek zaplacený, rezervace se nezaloží.`
  else if (code === 'invalid_input' && d.field) t = `Neplatné údaje — pole „${FIELD[d.field] || d.field}“ ${FIELD_REASON[d.reason] || 'má neplatnou hodnotu'}.`
  else if (code === 'withdrawal_expired' && p.until) t += ` (do ${fmtDate(p.until)}).`
  else if (code === 'active_bookings' && d.count) t += ` (${d.count})`
  if (!/[.)!?]$/.test(t)) t += '.'
  if ((code === 'sub_none' || code === 'sub_ended' || code === 'sub_not_active') && p.last) { const l = lastSubText(p.last); if (l) t += ` ${l}` }
  const next = d.next_possible_date
  if (next) t += ` Nejbližší možný termín: ${fmtDate(next)}.`
  return t
}
