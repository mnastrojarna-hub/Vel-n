// ===== _shared/agent-knowledge/live-tools-booking.ts =====
// Živé nástroje nad KONKRÉTNÍ rezervací (2026-12-17): get_cancel_terms, get_booking_payment_state,
// get_gear_add_options. Jen čtení. Přístup: aplikace = vlastní rezervace přihlášeného zákazníka; web = ověření
// volajícího agenta (LiveCtx.resolveBooking) — `full` (kontakt + heslo) uvolní částky a variabilní symbol.
// NIKDY nevrací adresu krypto peněženky, odkaz / token vratky, přístupové kódy ani údaje jiného zákazníka.

import { fmtIban, loadCompany } from '../company.ts'
import type { BookingAccess, LiveCtx } from './live-tools.ts'
import { loadBankTransfer } from './payment-facts.ts'

type Row = Record<string, unknown>
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const NOT_VERIFIED = { verified: false, note: 'Rezervaci se nepodařilo ověřit jako zákazníkovu — nic o ní nesděluj. Ověř ji standardním postupem (číslo rezervace, případně kontakt + poslední 4 znaky hesla).' }

/** Aplikace / agent zpráv: rezervace musí patřit zákazníkovi `userId`. Přijme UUID i krátké #XXXXXXXX. */
async function ownBooking(ctx: LiveCtx, raw: unknown): Promise<BookingAccess> {
  if (!ctx.userId) return { error: 'not_verified' }
  const ref = String(raw ?? '').trim().replace(/^#/, '')
  try {
    if (UUID.test(ref)) {
      const { data, error } = await ctx.sb.from('bookings').select('id, user_id').eq('id', ref).maybeSingle()
      return !error && data && data.user_id === ctx.userId ? { id: String(data.id), full: true } : { error: 'not_found' }
    }
    if (!/^[0-9a-f]{8}$/i.test(ref)) return { error: 'bad_booking_id' }
    const { data, error } = await ctx.sb.from('bookings').select('id').eq('user_id', ctx.userId).order('created_at', { ascending: false }).limit(100)
    const hit = !error && ((data || []) as Row[]).find((b) => String(b.id).toLowerCase().endsWith(ref.toLowerCase()))
    return hit ? { id: String(hit.id), full: true } : { error: 'not_found' }
  } catch { return { error: 'not_found' } }
}

async function access(ctx: LiveCtx, args: Row): Promise<BookingAccess> {
  try { return ctx.resolveBooking ? await ctx.resolveBooking(args) : await ownBooking(ctx, args.booking_id) } catch { return { error: 'not_verified' } }
}

async function cancelTerms(ctx: LiveCtx, args: Row): Promise<unknown> {
  const acc = await access(ctx, args)
  if (!acc.id) return NOT_VERIFIED
  if (!acc.full) {
    return { verified: false, needs_full_verification: true,
      note: 'Přesné storno konkrétní rezervace sdělíš až po plném ověření (kontakt + poslední 4 znaky hesla). Do té doby použij obecná pásma z get_policies("cancellation") / VOP a řekni, že přesnou částku ukáže storno v Upravit rezervaci. Předplatitel má u rezervace motorky storno 100 % do převzetí.' }
  }
  try {
    // Aplikace: pod JWT zákazníka (vlastnictví hlídá i server); jinak service role po ověření výše.
    const { data, error } = await (ctx.userSb || ctx.sb).rpc('get_booking_cancel_terms', { p_booking_id: acc.id })
    const d = (data || {}) as Row
    if (error || d.success !== true) {
      return { available: false, note: 'Storno podmínky této rezervace se nepodařilo spočítat — použij obecná pásma z get_policies("cancellation") / VOP a řekni, že přesnou částku vyčíslí systém při stornu.' }
    }
    return { verified: true, refund_pct: d.refund_pct, refund_amount_czk: d.refund_amount, free_cancel: d.free_cancel === true, reason: d.reason,
      status: d.status, cancellable: d.cancellable === true,
      note: d.reason === 'subscriber'
        ? 'Storno zdarma (100 %) — zákazník je předplatitel a motorku ještě nepřevzal.'
        : 'Běžná storno pásma (počítáno v hodinách do původního začátku, včetně stropu po posunu termínu). Platí k tomuto okamžiku — s blížícím se začátkem klesá. Zrušení provede zákazník sám (aplikace / web), ty neruší.' }
  } catch { return { available: false } }
}

const PAY_BASE = 'id, status, payment_status, total_price'
const PAY_EXT = PAY_BASE + ', pay_channel, payment_vs, qr_requested_at, chosen_payment_method, mod_surcharge_due, booking_kind, subscription_id'
const PAY_WIN = PAY_EXT + ', pay_hold_until' // sloupec od SQL 20261219b (okno na zaplacení)

async function paymentState(ctx: LiveCtx, args: Row): Promise<unknown> {
  const acc = await access(ctx, args)
  if (!acc.id) return NOT_VERIFIED
  const full = acc.full === true
  let b: Row | null = null
  for (const cols of [PAY_WIN, PAY_EXT, PAY_BASE]) {
    try {
      const { data, error } = await ctx.sb.from('bookings').select(cols).eq('id', acc.id).maybeSingle()
      if (!error && data) { b = data as Row; break }
    } catch { /* další pokus se základními sloupci */ }
  }
  if (!b) return { available: false, note: 'Stav platby se nepodařilo načíst — netvrď zaplaceno ani nezaplaceno.' }
  const paid = ['paid', 'partial_refund', 'refunded', 'refund_pending'].includes(String(b.payment_status))
  const out: Row = {
    verified: true, verification: full ? 'full' : 'booking_number_only',
    booking_status: b.status, payment_status: b.payment_status, paid,
    pay_channel: b.pay_channel ?? (paid ? null : 'card_or_not_chosen'),
    from_subscription: b.subscription_id != null ? true : undefined,
  }
  if (full) out.total_price_czk = b.total_price
  const now = Date.now()

  // Platba rezervace převodem (žije na řádku rezervace): lhůta od první volby QR.
  if (!paid && String(b.pay_channel) === 'qr') {
    const at = b.qr_requested_at ? Date.parse(String(b.qr_requested_at)) : NaN
    const win = b.pay_hold_until ? Date.parse(String(b.pay_hold_until)) : NaN // vyžádané okno appky (server ho drží)
    const holdMin = (await loadBankTransfer(ctx.sb, ctx.ch)).bookingMinutes
    const exp = Number.isFinite(win) && win > (Number.isFinite(at) ? at : 0) ? new Date(win).toISOString()
      : Number.isFinite(at) ? new Date(at + holdMin * 60 * 1000).toISOString() : null
    const bank: Row = { waiting: true, expires_at: exp, expired: exp ? Date.parse(exp) < now : undefined,
      note: 'Čeká se na připsání převodu. Po připsání se správným variabilním symbolem se rezervace potvrdí sama (obvykle minuty). Platební údaje má zákazník v e-mailu.' }
    if (full) {
      bank.variable_symbol = b.payment_vs ?? null
      try { const c = await loadCompany(ctx.sb); bank.account = c.account; bank.iban = fmtIban(c.iban) } catch { /* bez účtu */ }
    }
    out.bank_transfer = bank
  }
  // Doplatek úpravy převodem (bank_payment_requests) — tabulka nemusí existovat.
  try {
    const { data, error } = await ctx.sb.from('bank_payment_requests')
      .select('status, amount, vs, expires_at, change_kind, paid_at, created_at').eq('booking_id', acc.id).order('created_at', { ascending: false }).limit(1)
    const r = !error && (data || [])[0] as Row | undefined
    if (r) {
      const o: Row = { status: r.status, change_kind: r.change_kind ?? null, expires_at: r.expires_at, paid_at: r.paid_at ?? null,
        note: r.status === 'pending' ? 'Čeká doplatek úpravy rezervace převodem — změna se provede až po připsání; po lhůtě žádost propadne a rezervace zůstane beze změny.' : undefined }
      if (full) { o.amount_czk = r.amount; o.variable_symbol = r.vs }
      out.change_bank_request = o
    }
  } catch { /* bez tabulky */ }
  // Platba kryptoměnou — NIKDY adresa.
  try {
    const { data, error } = await ctx.sb.from('crypto_payment_requests')
      .select('kind, asset, status, reason, followup, expires_at, paid_at, detected_at, amount_czk, amount_crypto, created_at').eq('booking_id', acc.id).order('created_at', { ascending: false }).limit(1)
    const r = !error && (data || [])[0] as Row | undefined
    if (r) {
      const o: Row = { kind: r.kind, asset: r.asset, status: r.status, expires_at: r.expires_at, detected_at: r.detected_at ?? null, paid_at: r.paid_at ?? null,
        needs_staff: r.status === 'review' || r.followup != null,
        note: ({ pending: 'Čeká se na platbu kryptoměnou (zatím nezachycena).', detected: 'Platba je v síti zachycená a čeká na potvrzení — nic dalšího neposílat.',
          review: 'Platbu posuzuje obsluha (nedoplatek, přeplatek nebo pozdní platba) — zákazník nic neposílá znovu, ozve se mu obsluha.',
          expired: 'Nabídka vypršela bez platby — zákazník může zvolit platbu znovu.', paid: 'Zaplaceno kryptoměnou.' } as Row)[String(r.status)] ?? undefined }
      if (full) { o.amount_czk = r.amount_czk; o.amount_crypto = r.amount_crypto }
      out.crypto_payment = o
    }
  } catch { /* bez tabulky */ }
  // Vratka kryptoměnou — NIKDY odkaz / token / adresa.
  try {
    const { data, error } = await ctx.sb.from('crypto_refunds')
      .select('status, asset, amount_czk, created_at').eq('booking_id', acc.id).order('created_at', { ascending: false }).limit(1)
    const r = !error && (data || [])[0] as Row | undefined
    if (r) {
      const o: Row = { status: r.status, asset: r.asset,
        note: ({ awaiting_address: 'Vratka čeká, až zákazník přes odkaz z e-mailu zadá adresu své peněženky. Odkaz mu NEPOSÍLEJ — má ho v e-mailu; propadlý obnoví obsluha.',
          ready: 'Adresa je zadaná, vratku odešle obsluha.', sent: 'Vratka byla odeslána.', cancelled: 'Vratka kryptoměnou byla zrušena — řeší obsluha.' } as Row)[String(r.status)] ?? undefined }
      if (full) o.amount_czk = r.amount_czk
      out.crypto_refund = o
    }
  } catch { /* bez tabulky */ }
  if (Number(b.mod_surcharge_due) > 0) out.surcharge_due = full ? { amount_czk: b.mod_surcharge_due } : { open: true }
  out.refund = ({ refund_pending: 'Vratka je zadaná a čeká na zpracování.', partial_refund: 'Část platby byla vrácena.', refunded: 'Platba byla vrácena celá.' } as Row)[String(b.payment_status)] ?? undefined
  return out
}

async function gearAddOptions(ctx: LiveCtx, args: Row): Promise<unknown> {
  if (!ctx.userSb) return { available: false, note: 'Možnosti „Přidat kus“ jdou zjistit jen pro přihlášeného zákazníka — naveď ho do úpravy výpůjčky (aplikace / web Upravit rezervaci).' }
  const acc = await ownBooking(ctx, args.booking_id)
  if (!acc.id) return NOT_VERIFIED
  try {
    const { data, error } = await ctx.userSb.rpc('get_gear_add_options', { p_booking_id: acc.id })
    if (error || !data) return { available: false, note: '„Přidat kus“ teď nejde ověřit — neslibuj ho; zákazník uvidí možnosti v úpravě výpůjčky.' }
    return { ...(data as Row), hint: 'editable=false → řekni důvod (`reason`). Jinak vyjmenuj druhy a velikosti z `items`; `payment_required=true` → kus se přidá až po doplatku (`amount_due`). Cenu říkej jen jako doplatek (`surcharge`, chybí-li, `amount_due`) — `added_per_day` je průměr, neuváděj ho. `is_extra=true` = doplňková výbava za kus (velikost „UNI“ = bez velikosti, nezmiňuj ji). Přidání provede zákazník sám v úpravě výpůjčky.' }
  } catch { return { available: false } }
}

export async function execBookingLiveTool(name: string, args: Row, ctx: LiveCtx): Promise<unknown> {
  switch (name) {
    case 'get_cancel_terms': return await cancelTerms(ctx, args)
    case 'get_booking_payment_state': return await paymentState(ctx, args)
    case 'get_gear_add_options': return await gearAddOptions(ctx, args)
    default: return undefined
  }
}
