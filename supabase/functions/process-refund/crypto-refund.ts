// ===== process-refund/crypto-refund.ts =====
// Vratka platby kryptoměnou (plán K1 §6–7, K4 §4; SQL 20261214b4): rezervace / objednávka zaplacená kryptem se
// vrací VŽDY ručně ve stejné minci, přepočtem kurzem PŮVODNÍ platby. process-refund vystaví dobropis jako u převodu,
// místo Fio příkazu založí crypto_refunds (crypto_refund_open, idempotentní dle dobropisu) a pošle zákazníkovi
// e-mail s odkazem na zadání adresy (šablona crypto_refund_address). Bez SQL (tabulka / RPC chybí) je vše nečinné:
// cryptoPaidSource vrátí null a process-refund jede dnešní cestou.
// H6 (SQL 20261214d6): kryptem jde vrátit nejvýš to, co kryptem přišlo (po dřívějších vratkách), každá platba svým
// kurzem. Zbytek (`uncovered_czk`) process-refund pošle dál cestou platby převodem (Fio příkaz / ruční vratka) —
// nikdy se tiše neztratí. Bez d6 (RPC crypto_refund_capacity chybí) se chová jako dřív.
// deno-lint-ignore-file no-explicit-any

const SITE_URL = (Deno.env.get('SITE_URL') || 'https://www.motogo24.cz').replace(/\/$/, '')

/** Názvy pro texty (zdroj pravdy pro párování je edge _shared/crypto; tady jen popisky). */
const ASSET_TEXT: Record<string, { sym: string; name: string; net: string }> = {
  btc: { sym: 'BTC', name: 'Bitcoin', net: 'Bitcoin' },
  ltc: { sym: 'LTC', name: 'Litecoin', net: 'Litecoin' },
  dgb: { sym: 'DGB', name: 'DigiByte', net: 'DigiByte' },
  usdt_trc20: { sym: 'USDT', name: 'USDT', net: 'Tron (TRC-20)' },
  usdt_erc20: { sym: 'USDT', name: 'USDT', net: 'Ethereum (ERC-20)' },
  usdc_erc20: { sym: 'USDC', name: 'USDC', net: 'Ethereum (ERC-20)' },
}
export const assetText = (a: string) => ASSET_TEXT[a] || { sym: String(a || '').toUpperCase(), name: String(a || ''), net: String(a || '') }

export interface CryptoSource { asset: string; rate_czk: number; covered_czk?: number | null; uncovered_czk?: number | null }

/** Kolik Kč lze cíli ještě vrátit kryptem (bez částky), resp. jak se rozdělí konkrétní částka. null = RPC chybí / chyba. */
export async function cryptoRefundPlan(supabase: any, t: { bookingId?: string | null; orderId?: string | null }, amountCzk?: number | null):
  Promise<{ covered_czk: number; uncovered_czk: number } | null> {
  try {
    const { data, error } = await supabase.rpc('crypto_refund_capacity', { p_booking_id: t.bookingId || null, p_order_id: t.orderId || null,
      p_amount_czk: amountCzk == null ? null : Math.round(Math.abs(Number(amountCzk) || 0) * 100) / 100 })
    if (error || !data || data.error) return null
    return { covered_czk: Number(data.covered_czk) || 0, uncovered_czk: Number(data.uncovered_czk) || 0 }
  } catch { return null }
}
export const cryptoCapacityCzk = async (supabase: any, t: { bookingId?: string | null; orderId?: string | null }) =>
  (await cryptoRefundPlan(supabase, t))?.covered_czk ?? 0

/** Zdroj pro vratku částky: null i tehdy, když kryptem už není co vracet (vše vráceno) → běžná cesta převodem. */
export async function cryptoRefundSource(supabase: any, t: { bookingId?: string | null; orderId?: string | null }, amountCzk: number): Promise<CryptoSource | null> {
  const src = await cryptoPaidSource(supabase, t)
  if (!src) return null
  const plan = await cryptoRefundPlan(supabase, t, amountCzk)
  if (!plan) return src
  if (!(plan.covered_czk > 0)) return null
  return { ...src, covered_czk: plan.covered_czk, uncovered_czk: plan.uncovered_czk }
}

/** Poslední ZAPLACENÁ krypto platba rezervace / objednávky, jinak null (i když tabulka ještě neexistuje). */
export async function cryptoPaidSource(supabase: any, t: { bookingId?: string | null; orderId?: string | null }): Promise<CryptoSource | null> {
  if (!t.bookingId && !t.orderId) return null
  try {
    let q = supabase.from('crypto_payment_requests').select('asset, rate_czk, paid_at').eq('status', 'paid')
    q = t.bookingId ? q.eq('booking_id', t.bookingId) : q.eq('order_id', t.orderId)
    const { data, error } = await q.order('paid_at', { ascending: false }).limit(1)
    if (error || !Array.isArray(data) || !data.length || !data[0]?.asset) return null
    return { asset: String(data[0].asset), rate_czk: Number(data[0].rate_czk) || 0 }
  } catch { return null }
}

/** Věta na dobropis (K1 §6). Se zdrojem z cryptoRefundSource uvede i část, která se vrací převodem (H6). */
export function cryptoCreditNoteLine(src: string | CryptoSource, days = 30): string {
  const asset = typeof src === 'string' ? src : src.asset
  const rest = typeof src === 'string' ? 0 : Number(src.uncovered_czk) || 0
  if (rest > 1 && typeof src !== 'string') {
    const kc = (n: number) => `${n.toLocaleString('cs-CZ')} Kč`
    return `Z částky bude ${kc(Number(src.covered_czk) || 0)} vráceno v kryptoměně (${assetText(asset).sym}) do ${days} dnů na adresu sdělenou zákazníkem (přepočet kurzem původní platby); zbytek ${kc(rest)} převodem na účet.`
  }
  return `Částka bude vrácena v kryptoměně (${assetText(asset).sym}) do ${days} dnů na adresu sdělenou zákazníkem; přepočet kurzem původní platby.`
}

const daysBetween = (from: string | null | undefined, to: string | null | undefined): number => {
  const d = Math.round((Date.parse(String(to || '')) - Date.parse(String(from || ''))) / 86400_000)
  return Number.isFinite(d) && d > 0 ? d : 30
}
const fmtAmount = (n: unknown) => {
  const x = Number(n)
  return Number.isFinite(x) ? x.toFixed(8).replace(/\.?0+$/, '') : String(n ?? '')
}

export interface OpenedCryptoRefund { id: string; asset: string; amount_crypto: number; reused: boolean; mailed: boolean
  /** H6: Kč, které kryptem vrátit nejde (0 = vše kryto) + kolik kryto */
  uncovered_czk: number; covered_czk: number; count: number }

/**
 * Založí krypto vratku (crypto_refund_open) a pošle zákazníkovi odkaz na zadání adresy (jen u nové vratky).
 * Vrací null, když vratku založit nešlo (chybí SQL, žádná zaplacená krypto platba, nic k vrácení) — volající pak
 * pokračuje dnešní ruční cestou a obsluha vratku vyřeší ručně.
 */
export async function openCryptoRefund(supabase: any, a: {
  bookingId?: string | null; orderId?: string | null; creditNoteId?: string | null; amountCzk: number
  email?: string | null; customerId?: string | null; targetLabel: string
  dlog?: (action: string, status: string, extra?: Record<string, unknown>) => unknown
}): Promise<OpenedCryptoRefund | null> {
  let row: any = null
  try {
    const { data, error } = await supabase.rpc('crypto_refund_open', {
      p_booking_id: a.bookingId || null, p_order_id: a.orderId || null, p_credit_note_id: a.creditNoteId || null, p_amount_czk: a.amountCzk,
    })
    if (error || !data || data.success === false) {
      await a.dlog?.('crypto_refund_open_failed', 'error', { error: error?.message || data?.error || 'empty', amount: a.amountCzk })
      return null
    }
    row = data
  } catch (e) {
    await a.dlog?.('crypto_refund_open_failed', 'error', { error: (e as Error).message })
    return null
  }
  const reused = !!row.reused
  const rows: any[] = Array.isArray(row.refunds) && row.refunds.length ? row.refunds : [row]
  const uncovered = Math.max(0, Number(row.uncovered_czk) || 0)
  const covered = row.covered_czk != null ? Number(row.covered_czk) || 0 : rows.reduce((s, f) => s + (Number(f.amount_czk) || 0), 0)
  let mailed = false
  // platby více mincemi → vratka (a e-mail s odkazem na adresu) ke každé zvlášť
  for (const f of rows) if (!reused && a.email && f.address_token && (f.status ?? 'awaiting_address') === 'awaiting_address') {
    const row = f
    const t = assetText(row.asset)
    try {
      const SB = Deno.env.get('SUPABASE_URL') ?? ''
      const KEY = (Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) ?? ''
      const res = await fetch(`${SB}/functions/v1/send-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY, apikey: KEY },
        body: JSON.stringify({
          to: a.email, customer_id: a.customerId || null, booking_id: a.bookingId || null, order_id: a.orderId || null,
          template_slug: 'crypto_refund_address',
          template_vars: {
            lead: `${a.targetLabel}: vracíme vám platbu v kryptoměně.`, asset_name: t.name, network: t.net,
            amount_crypto: `${fmtAmount(row.amount_crypto)} ${t.sym}`, amount: `${Number(row.amount_czk ?? a.amountCzk).toLocaleString('cs-CZ')} Kč`,
            deadline: `${daysBetween(row.created_at, row.due_at)} dnů`, refund_url: `${SITE_URL}/vratka-krypto?t=${row.address_token}`,
            target_label: a.targetLabel,
          },
        }),
      })
      mailed = res.ok || mailed
    } catch (e) { console.warn('[process-refund] crypto refund mail failed:', (e as Error).message) }
  }
  await a.dlog?.('crypto_refund_opened', uncovered > 1 ? 'warning' : 'info', { refund_id: row.id, asset: row.asset, amount_crypto: row.amount_crypto, reused, mailed,
    refunds: rows.length, covered_czk: covered, uncovered_czk: uncovered })
  return { id: String(row.id), asset: String(row.asset), amount_crypto: Number(row.amount_crypto), reused, mailed,
    uncovered_czk: uncovered, covered_czk: covered, count: rows.length }
}

/**
 * Objednávka e-shopu / poukaz zaplacený kryptem (K4 §4.6): bez dobropisu (k objednávkám se nevystavuje), jen krypto
 * vratka + e-mail. null = objednávka nebyla placená kryptem (nebo SQL chybí) → process-refund vrátí dnešní no_stripe_payment.
 */
export async function cryptoOrderRefund(supabase: any, orderId: string, amount: number | undefined,
  dlog: (action: string, status: string, extra?: Record<string, unknown>) => unknown): Promise<Record<string, unknown> | null> {
  const src = await cryptoPaidSource(supabase, { orderId })
  if (!src) return null
  const { data: ord } = await supabase.from('shop_orders').select('id, order_number, total, customer_id, customer_email').eq('id', orderId).maybeSingle()
  const total = Number(ord?.total) || 0
  const czk = Number(amount) > 0 ? Math.min(Number(amount), total > 0 ? total : Number(amount)) : total
  if (!(czk > 0)) return { success: false, code: 'nothing_to_refund', error: 'Nulová částka vratky.' }
  const r = await openCryptoRefund(supabase, {
    orderId, amountCzk: czk, email: ord?.customer_email || null, customerId: ord?.customer_id || null,
    targetLabel: `Objednávka ${ord?.order_number || '#' + String(orderId).slice(-8).toUpperCase()}`, dlog,
  })
  if (!r) return { success: false, code: 'crypto_refund_failed', error: 'Krypto vratku se nepodařilo založit (zkontrolujte, zda zbývá co vracet).' }
  // H6: objednávka nemá cestu „převodem“ → nekrytý zbytek jen přiznat (Velín ho ukáže; vrací obsluha ručně)
  return { success: true, manual: true, crypto: true, code: 'crypto_refund_pending', amount: czk, crypto_refund_id: r.id, asset: r.asset, amount_crypto: r.amount_crypto, mailed: r.mailed,
    ...(r.uncovered_czk > 1 ? { capped: true, uncovered_czk: r.uncovered_czk, crypto_amount_czk: r.covered_czk } : {}) }
}
