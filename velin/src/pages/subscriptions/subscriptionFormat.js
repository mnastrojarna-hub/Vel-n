// Popisky a formáty sekce Předplatné (stavy, platby, chybové kódy P12b) — jen čeština (Velín).

export const STATUS = {
  pending: { label: 'Čeká na platbu', color: '#b45309', bg: '#fef3c7' },
  active: { label: 'Aktivní', color: '#15803d', bg: '#dcfce7' },
  suspended: { label: 'Pozastavené', color: '#b91c1c', bg: '#fee2e2' },
  defaulted: { label: 'Zesplatněné', color: '#fff', bg: '#b91c1c' },
  ended: { label: 'Ukončené', color: '#475569', bg: '#f1f5f9' },
  cancelled: { label: 'Zrušené', color: '#475569', bg: '#f1f5f9' },
}
export const statusOf = (s) => STATUS[s] || { label: s || '—', color: '#475569', bg: '#f1f5f9' }

export const BILLING = { monthly: 'Měsíčně (karta)', annual: 'Ročně' }
export const CHANNEL = { card: 'Karta', bank: 'Převod / QR', crypto: 'Kryptoměna' }
export const PAY_KIND = {
  installment: 'Měsíční splátka', annual: 'Roční platba', renewal: 'Obnovení', upgrade: 'Vyšší tarif',
  accelerated: 'Zesplatněný zbytek', debt: 'Dlužné splátky',
}
export const PAY_STATUS = { paid: 'Zaplaceno', failed: 'Neprošlo', refunded: 'Vráceno', void: 'Zneplatněno' }
export const DEBT_KIND = { installments: 'Dlužné splátky (konec pozastavení)', accelerated: 'Zesplatnění zbytku období' }
export const DEBT_STATUS = { open: 'Otevřená', paid: 'Zaplacená', written_off: 'Odepsaná' }
export const REFUND_REASON = { withdrawal: 'Odstoupení do 14 dnů', admin: 'Obsluha', late_payment: 'Pozdní / nečekaná platba', duplicate: 'Dvojí platba' }
export const REFUND_STATUS = { pending: 'Čeká na odeslání', sent: 'Odesláno', failed: 'Selhalo', cancelled: 'Zrušeno' }
export const SOURCE = { web: 'Web', app: 'Aplikace (Android)', app_ios: 'Aplikace (iPhone)', velin: 'Velín' }

export const EVENT = {
  created: 'Založeno', activated: 'Aktivováno', replaced: 'Nahrazeno novým', pending_expired: 'Nezaplaceno — vypršelo',
  payment: 'Platba přijata', payment_failed: 'Platba neprošla', dunning_reminder: 'Upomínka', suspended: 'Pozastaveno',
  final_notice: 'Poslední výzva', accelerated: 'Zesplatněno', renewal_notice: 'Upozornění na obnovení',
  renewal_stop: 'Obnovení vypnuto (Stripe)', renewal_charge: 'Stržení obnovení', renewal_paid: 'Obnovení zaplaceno',
  renewal_failed: 'Obnovení neprošlo', renewed: 'Obnoveno', ended: 'Skončilo', conflict: 'Kolize výpůjčky (pauza)',
  withdrawn: 'Odstoupení', upgraded: 'Vyšší tarif', auto_renew_on: 'Automatické obnovení zapnuto',
  auto_renew_off: 'Automatické obnovení vypnuto', early_start: 'Souhlas „čerpat hned“', late_payment_refund: 'Vratka pozdní platby',
  order_paid_failed: 'Platba objednávky nezpracována', next_plan_set: 'Tarif dalšího období', refund_sent: 'Vratka odeslána',
  refund_failed: 'Vratka selhala', refund_cancelled: 'Vratka zrušena', admin_suspend: 'Obsluha: pozastaveno',
  admin_resume: 'Obsluha: obnoveno', admin_end: 'Obsluha: ukončeno', admin_cancel: 'Obsluha: zrušeno',
  admin_update: 'Obsluha: úprava', admin_debt_write_off: 'Obsluha: odpis pohledávky', admin_change: 'Obsluha: úprava výpůjčky',
  booking_applied: 'Výpůjčka z předplatného', booking_changed: 'Změna výpůjčky', booking_swapped: 'Výměna motorky', booking_cancelled: 'Zrušená výpůjčka',
  revived: 'Obnoveno pozdní platbou', billing_changed: 'Změna způsobu platby', admin_set_billing: 'Obsluha: roční ↔ měsíční platba',
  admin_mark_paid: 'Obsluha: označeno jako zaplacené', card_bound: 'Karta uložena pro měsíční platbu',
  resend_contract: 'Znovu poslat smlouvu', resend_confirmation: 'Znovu poslat potvrzení', resend_payment_request: 'Znovu poslat výzvu k platbě',
  admin_booking: 'Obsluha: výpůjčka z předplatného', booking_override: 'Výpůjčka s přebitím pravidel',
  payment_installment: 'Splátka přijata', payment_renewal: 'Obnovení zaplaceno', payment_debt: 'Dluh uhrazen', payment_accelerated: 'Zesplatněný zbytek uhrazen',
}
export const eventLabel = (t) => EVENT[t] || t

export const CONFLICT = { pause: 'Kolize s pauzou po pozdním vrácení', validity: 'Mimo platnost předplatného', overdue: 'Neuhrazená platba' }

const ERR = {
  forbidden: 'Nedostatečná oprávnění.', not_found: 'Nenalezeno.', wrong_status: 'V tomto stavu akci nelze provést.',
  no_card_subscription: 'Předplatné nemá kartu u platební brány — kartu zadává zákazník sám (web / appka).',
  stripe_subscription_missing: 'Předplatné nemá kartu u platební brány — kartu zadává zákazník sám (web / appka).',
  no_stripe_customer: 'Zákazník zatím nemá u platební brány uloženou kartu — zadá ji sám (web / appka).',
  payment_required: 'Změna vyžaduje doplatek — není uložená; zákazník ho zaplatí v úpravě rezervace (web / appka).',
  internal_error: 'Na serveru nastala chyba — zkuste to za chvíli znovu.', subscription_unavailable: 'Předplatné není na serveru dostupné.',
  invalid_input: 'Neplatné údaje.', plan_unavailable: 'Tarif není k dispozici.', note_required: 'Při přebití pravidel je poznámka povinná.',
  blocked: 'Zákazník je zablokovaný.', dob_required: 'Zákazník nemá vyplněné datum narození.', underage: 'Zákazníkovi není 18 let.',
  monthly_card_only: 'Měsíční platba jde jen kartou.', sales_closed: 'Prodej předplatného je vypnutý (CMS → Feature flags).',
  already_subscribed: 'Zákazník už má živé předplatné.', sold_out: 'Tarif je vyprodaný (strop počtu).',
  no_debt: 'Není co doplatit.', nothing_to_pay: 'Není co doplatit.', use_card: 'Tuto platbu jde provést jen kartou.',
  sub_payment_overdue: 'Předplatné má neuhrazenou platbu.', not_subscription: 'Rezervace není z předplatného.',
  sub_none: 'Zákazník nemá aktivní předplatné.', sub_pending: 'Předplatné čeká na zaplacení.', sub_ended: 'Předplatné už není aktivní.',
  sub_not_started: 'Čerpání ještě nezačalo', sub_outside_validity: 'Termín přesahuje platnost předplatného',
  sub_moto_unavailable: 'Motorka není v termínu volná.', sub_license: 'Zákazník nemá potřebné řidičské oprávnění',
  sub_branch: 'Pobočka motorky není v tarifu.', sub_too_long: 'Výpůjčka je delší, než tarif dovoluje',
  sub_max_future: 'Zákazník už má maximální počet budoucích výpůjček z předplatného.',
  sub_pause: 'Nedodržená pauza mezi výpůjčkami', sub_pause_between: 'Nedodržená pauza mezi výpůjčkami', invalid_range: 'Neplatný termín.',
  self_service_no_delivery: 'Přistavení ze samoobslužné pobočky je vypnuté.', outside_cz: 'Adresa dopravy je mimo Českou republiku.',
  payment_in_progress: 'Zákazník právě platí jinou cestou — zkuste to za pár minut.', not_applicable: 'U této rezervace předplatné nejde použít.',
  active_start_locked: 'Začátek probíhající výpůjčky nejde změnit.', active_moto_locked: 'Motorku probíhající výpůjčky nejde změnit (použijte výměnu).',
  active_pickup_time_locked: 'Čas vyzvednutí probíhající výpůjčky nejde změnit.', sub_chain_locked: 'Výpůjčka je součástí výměny motorky — upravte celý řetěz.',
  no_change: 'Beze změny.', moto_not_found: 'Motorka nenalezena.', trailer_staffed_only: 'Vozík jen na pobočce s obsluhou.',
  network: 'Spojení selhalo — zkuste to znovu.',
  missing: 'Tato akce bude dostupná po nasazení aktualizace databáze předplatného.',
  not_annual: 'Předplatné se neplatí ročně.', already_monthly: 'Další období už je nastavené na měsíční platbu kartou.',
  already_annual: 'Další období už je nastavené na roční platbu.', already: 'Už je to tak nastavené.',
  sub_not_revived: 'Ukončené předplatné nejde touto platbou obnovit — platba je zařazená k vrácení (Předplatné → Vratky).',
  sub_two_steps: 'Změnu termínu a místa proveďte ve dvou krocích.', sub_no_payment_needed: 'U výpůjčky z předplatného se nic nedoplácí.',
  renewal_already_paid: 'Obnovení je už zaplacené.', not_active: 'Předplatné není aktivní.', not_pending: 'Předplatné nečeká na první platbu.',
  amount_required: 'Zadejte částku.', paid_mismatch: 'Částka nesouhlasí s tím, co má být zaplaceno.', amount_mismatch: 'Částka nesouhlasí s tím, co má být zaplaceno.',
  debt_not_found: 'Pohledávka nenalezena nebo už není otevřená.', invalid_method: 'Neplatný způsob úhrady.', invalid_what: 'Neplatný druh platby.',
  nothing_to_resend: 'Není co poslat (např. žádná otevřená platba).', no_contract: 'Smlouva ještě nebyla vystavena.',
  rate_limited: 'Stejný e-mail byl odeslán před chvílí — zkuste to později.', moto_inactive: 'Motorka není v provozu.',
  overlap: 'Zákazník má v termínu jinou rezervaci.', customer_overlap: 'Zákazník má v termínu jinou rezervaci.',
  unauthenticated: 'Přihlášení vypršelo — přihlaste se znovu.', error: 'Akce se nezdařila',
}

/** Kódy pravidel tarifu, která smí obsluha vědomě přebít (dostupnost motorky a stav předplatného ne). */
export const OVERRIDABLE = ['sub_pause', 'sub_pause_between', 'sub_too_long', 'sub_max_future', 'sub_branch', 'sub_not_started', 'sub_outside_validity', 'sub_license']
/** Popis přebitého pravidla z odpovědi serveru (řetězec = kód, nebo { code, params }). */
export function ruleLabel(x) {
  if (x && typeof x === 'object') return errText({ code: x.code || x.rule, data: { params: x.params || {} } })
  return errText({ code: String(x) })
}

/** Text chyby z odpovědi API ({code, data}) včetně parametrů pravidel. */
export function errText(r) {
  const code = r?.missing ? 'missing' : r?.lost ? 'network' : (r?.code || r?.error || 'error')
  const p = r?.data?.params || r?.params || {}
  // neznámý kód / hláška databáze: česká věta + původní text v závorce (ať jde dohledat)
  let t = ERR[code] || (/forbidden|permission denied|not allowed/i.test(code) ? ERR.forbidden
    : /violates|constraint|invalid input|null value|out of range|^2[23][0-9A-Z]{3}$/i.test(code) ? `Server hodnoty nepřijal — zkontrolujte zadané údaje (${String(code).slice(0, 140)})`
      : `Akce se nezdařila (${code})`)
  if (code === 'sub_not_started' && p.date) t += ` — čerpat lze od ${fmtDate(p.date)}.`
  else if (code === 'sub_outside_validity' && p.ends_at) t += ` (platí do ${fmtDate(p.ends_at)}).`
  else if (code === 'sub_too_long' && p.max_days) t += ` (nejvýš ${p.max_days} dní${p.extra_days ? `, ${p.extra_days} dní navíc za ${fmtKc(p.extra_price)}` : ''}).`
  else if ((code === 'sub_pause' || code === 'sub_pause_between') && p.date) t += ` — nejdřív ${fmtDate(p.date)} (pauza ${p.pause_days ?? '?'} dní).`
  else if (code === 'sub_license' && p.required) t += ` (${p.required}).`
  else if (!/[.)]$/.test(t)) t += '.'
  const next = r?.data?.next_possible_date
  if (next) t += ` Nejbližší možný termín: ${fmtDate(next)}.`
  return t
}

export function fmtDate(d) {
  if (!d) return '—'
  const x = new Date(String(d).length === 10 ? `${d}T12:00:00` : d)
  return isNaN(x) ? String(d) : x.toLocaleDateString('cs-CZ')
}
export function fmtDT(d) {
  if (!d) return '—'
  const x = new Date(d)
  return isNaN(x) ? String(d) : x.toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
export const fmtKc = (n) => (n == null || n === '' ? '—' : `${Math.round(Number(n)).toLocaleString('cs-CZ')} Kč`)

/** Měsíční pravidelný příjem z předplatného (roční / 12). */
export function monthlyValue(s) {
  if (s.billing === 'annual') return Number(s.price_period || 0) / 12
  return Number(s.monthly_price || 0)
}

export const daysTo = (d) => (d ? Math.ceil((Date.parse(`${String(d).slice(0, 10)}T12:00:00`) - Date.now()) / 86400000) : null)
export const isLive = (s) => ['pending', 'active', 'suspended', 'defaulted'].includes(s?.status)
